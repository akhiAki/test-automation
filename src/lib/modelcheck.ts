export interface CheckOptions {
  baseUrl: string;
  model?: string;
  apiKey?: string;
  timeoutMs: number;
  tools: boolean;
  longPromptTokens?: number;
}

export type Verdict = 'ok' | 'fail' | 'skipped';
export type Capability = 'yes' | 'no' | 'unknown';

export interface CheckResult {
  name: string;
  verdict: Verdict;
  detail: string;
  ms: number | null;
}

export interface ModelCheckReport {
  baseUrl: string;
  model: string | null;
  availableModels: string[];
  contextReported: number | null;
  checks: CheckResult[];
  capabilities: { tool_calling: Capability; structured_json_output: Capability };
  /** 0 all checks ok, 1 a capability check failed, 3 the server is unreachable or chat does not work. */
  exitCode: number;
}

interface Reply {
  status: number;
  json: unknown;
  text: string;
  ms: number;
}

async function send(
  fetchImpl: typeof fetch,
  method: string,
  url: string,
  apiKey: string | undefined,
  body: unknown,
  timeoutMs: number,
): Promise<Reply> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (apiKey) headers.authorization = `Bearer ${apiKey}`;
  const started = Date.now();
  const res = await fetchImpl(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text, ms: Date.now() - started };
}

function errorText(error: unknown): string {
  const e = error as { name?: string; message?: string; cause?: { code?: string } };
  if (e.name === 'TimeoutError') return 'timed out';
  return e.cause?.code ?? e.message ?? 'unknown error';
}

function apiError(reply: Reply): string {
  const body = reply.json as { error?: { message?: string } | string } | null;
  const fromJson = typeof body?.error === 'string' ? body.error : body?.error?.message;
  return `HTTP ${reply.status}: ${(fromJson ?? reply.text).slice(0, 200)}`;
}

/** Remove <think>...</think> blocks that some models put before their answer. */
export function stripThinking(text: string): string {
  let out = text;
  for (;;) {
    const start = out.indexOf('<think>');
    if (start === -1) break;
    const end = out.indexOf('</think>', start);
    out = end === -1 ? out.slice(0, start) : out.slice(0, start) + out.slice(end + '</think>'.length);
  }
  return out.trim();
}

interface Message {
  content: string;
  hasReasoning: boolean;
  toolCalls: Array<{ name: string; args: string }>;
  promptTokens: number | null;
  completionTokens: number | null;
}

function firstMessage(json: unknown): Message | null {
  const body = json as {
    choices?: Array<{
      message?: {
        content?: unknown;
        reasoning_content?: unknown;
        tool_calls?: Array<{ function?: { name?: string; arguments?: string } }>;
      };
    }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  } | null;
  const m = body?.choices?.[0]?.message;
  if (!m) return null;
  return {
    content: stripThinking(typeof m.content === 'string' ? m.content : ''),
    hasReasoning: typeof m.reasoning_content === 'string' && m.reasoning_content !== '',
    toolCalls: (m.tool_calls ?? []).map((t) => ({ name: t.function?.name ?? '', args: t.function?.arguments ?? '' })),
    promptTokens: body?.usage?.prompt_tokens ?? null,
    completionTokens: body?.usage?.completion_tokens ?? null,
  };
}

/** The smallest context size the model entry reports (servers use different field names). */
export function reportedContext(entry: Record<string, unknown>): number | null {
  const limit = entry.limit as { context?: unknown } | undefined;
  const candidates = [entry.max_model_len, entry.context_length, entry.max_context_length, entry.context_window, limit?.context];
  const numbers = candidates.filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0);
  return numbers.length > 0 ? Math.min(...numbers) : null;
}

const NEEDLE = 'PINEAPPLE-7';

function longPrompt(tokens: number): string {
  const filler = 'The quick brown fox jumps over the lazy dog. ';
  const body = filler.repeat(Math.ceil((tokens * 4) / filler.length));
  return `The secret word is ${NEEDLE}. ${body}\n\nQuestion: what is the secret word mentioned at the very beginning? Answer with the word only.`;
}

export async function runModelCheck(o: CheckOptions, fetchImpl: typeof fetch = fetch): Promise<ModelCheckReport> {
  let base = o.baseUrl;
  while (base.endsWith('/')) base = base.slice(0, -1);
  const checks: CheckResult[] = [];
  const add = (name: string, verdict: Verdict, detail: string, ms: number | null = null): CheckResult => {
    const result = { name, verdict, detail, ms };
    checks.push(result);
    return result;
  };
  const chat = (model: string, content: string, extra: Record<string, unknown>, timeoutMs: number): Promise<Reply> =>
    send(fetchImpl, 'POST', `${base}/chat/completions`, o.apiKey, { model, messages: [{ role: 'user', content }], temperature: 0, max_tokens: 512, ...extra }, timeoutMs);

  let toolCalling: Capability = 'unknown';
  let json: Capability = 'unknown';

  // 1. Model list
  let available: string[] = [];
  let contextReported: number | null = null;
  let entries: Array<Record<string, unknown>> = [];
  try {
    const reply = await send(fetchImpl, 'GET', `${base}/models`, o.apiKey, undefined, o.timeoutMs);
    const data = (reply.json as { data?: Array<Record<string, unknown>> } | null)?.data;
    if (reply.status === 200 && Array.isArray(data)) {
      entries = data;
      available = data.map((e) => String(e.id ?? '')).filter((id) => id !== '');
      add('models', 'ok', `${available.length} model(s): ${available.slice(0, 8).join(', ')}`, reply.ms);
    } else {
      const hint = reply.status === 404 ? ' (the base URL should end with /v1)' : reply.status === 401 || reply.status === 403 ? ' (API key missing or wrong)' : '';
      add('models', 'fail', `${apiError(reply)}${hint}`, reply.ms);
    }
  } catch (error) {
    add('models', 'fail', `cannot reach the server: ${errorText(error)}`);
  }

  const model = o.model ?? available[0] ?? null;
  if (model !== null && available.length > 0) {
    const entry = entries.find((e) => e.id === model);
    if (entry === undefined) add('model listed', 'fail', `${model} is not in the list; the server may still accept it as an alias`);
    else {
      contextReported = reportedContext(entry);
      add('model listed', 'ok', contextReported === null ? 'no context size reported' : `reported context: ${contextReported} tokens (smallest of the reported fields)`);
    }
  }

  const skipAll = (reason: string): void => {
    for (const name of ['chat', 'tool calling', 'json answer']) add(name, 'skipped', reason);
  };
  if (model === null) {
    skipAll('no model id (pass --model)');
    return finish();
  }

  // 2. Plain chat
  let chatOk = false;
  try {
    const reply = await chat(model, 'Reply with exactly the word OK and nothing else.', {}, o.timeoutMs);
    const message = firstMessage(reply.json);
    if (reply.status !== 200 || message === null) add('chat', 'fail', apiError(reply), reply.ms);
    else if (message.content.toUpperCase().includes('OK')) {
      chatOk = true;
      const speed = message.completionTokens !== null && reply.ms > 0 ? `, ${(message.completionTokens / (reply.ms / 1000)).toFixed(1)} tokens/s` : '';
      add('chat', 'ok', `answered in ${reply.ms} ms${speed}${message.hasReasoning ? '; reasoning is returned in a separate field' : ''}`, reply.ms);
    } else {
      chatOk = true;
      add('chat', 'fail', `unexpected answer: ${message.content.slice(0, 120) || '(empty; the token limit may have been used by reasoning)'}`, reply.ms);
    }
  } catch (error) {
    add('chat', 'fail', errorText(error));
  }
  if (!chatOk) {
    for (const name of ['tool calling', 'json answer']) add(name, 'skipped', 'chat does not work');
    return finish();
  }

  // 3. Tool calling
  if (!o.tools) add('tool calling', 'skipped', 'switched off with --no-tools');
  else {
    const tool = {
      type: 'function',
      function: {
        name: 'add_numbers',
        description: 'Add two integers and return the sum.',
        parameters: { type: 'object', properties: { a: { type: 'integer' }, b: { type: 'integer' } }, required: ['a', 'b'] },
      },
    };
    try {
      const reply = await chat(model, 'Use the add_numbers tool to add 17 and 25.', { tools: [tool], tool_choice: 'auto' }, o.timeoutMs);
      const message = firstMessage(reply.json);
      if (reply.status !== 200 || message === null) {
        toolCalling = reply.status >= 400 && reply.status < 500 ? 'no' : 'unknown';
        add('tool calling', 'fail', apiError(reply), reply.ms);
      } else {
        const call = message.toolCalls[0];
        let args: { a?: number; b?: number } = {};
        try {
          args = JSON.parse(call?.args ?? '{}') as { a?: number; b?: number };
        } catch {
          args = {};
        }
        if (call?.name === 'add_numbers' && Number(args.a) + Number(args.b) === 42) {
          toolCalling = 'yes';
          add('tool calling', 'ok', `called add_numbers with valid arguments (${reply.ms} ms)`, reply.ms);
        } else {
          toolCalling = 'no';
          add('tool calling', 'fail', call ? `called ${call.name} with arguments ${call.args.slice(0, 80)}` : `no tool call; answered in text: ${message.content.slice(0, 80)}`, reply.ms);
        }
      }
    } catch (error) {
      add('tool calling', 'fail', errorText(error));
    }
  }

  // 4. JSON answer
  try {
    const reply = await chat(model, 'Return only a JSON object with the keys ok (boolean true) and n (number 3), nothing else.', {}, o.timeoutMs);
    const message = firstMessage(reply.json);
    const text = message?.content ?? '';
    const from = text.indexOf('{');
    const to = text.lastIndexOf('}');
    let parsed: { ok?: unknown; n?: unknown } | null = null;
    if (from !== -1 && to > from) {
      try {
        parsed = JSON.parse(text.slice(from, to + 1)) as { ok?: unknown; n?: unknown };
      } catch {
        parsed = null;
      }
    }
    if (parsed !== null && parsed.ok === true && parsed.n === 3) {
      json = 'yes';
      add('json answer', 'ok', `valid JSON (${reply.ms} ms)`, reply.ms);
    } else add('json answer', 'fail', reply.status === 200 ? `not the requested JSON: ${text.slice(0, 100)}` : apiError(reply), reply.ms);
  } catch (error) {
    add('json answer', 'fail', errorText(error));
  }

  // 5. Long prompt (optional)
  if (o.longPromptTokens !== undefined) {
    try {
      const reply = await chat(model, longPrompt(o.longPromptTokens), { max_tokens: 64 }, Math.max(o.timeoutMs, 600_000));
      const message = firstMessage(reply.json);
      if (reply.status !== 200 || message === null) add('long prompt', 'fail', apiError(reply), reply.ms);
      else {
        const used = message.promptTokens === null ? 'prompt size not reported' : `${message.promptTokens} prompt tokens`;
        if (message.content.toUpperCase().includes(NEEDLE)) add('long prompt', 'ok', `found the word at the start of the prompt (${used}, ${reply.ms} ms)`, reply.ms);
        else add('long prompt', 'fail', `did not find the word (${used}): ${message.content.slice(0, 80)}`, reply.ms);
      }
    } catch (error) {
      add('long prompt', 'fail', errorText(error));
    }
  }
  return finish();

  function finish(): ModelCheckReport {
    const chatCheck = checks.find((c) => c.name === 'chat');
    const exitCode = chatCheck?.verdict !== 'ok' ? 3 : checks.some((c) => c.verdict === 'fail') ? 1 : 0;
    return {
      baseUrl: base,
      model,
      availableModels: available,
      contextReported,
      checks,
      capabilities: { tool_calling: toolCalling, structured_json_output: json },
      exitCode,
    };
  }
}

export function formatReport(r: ModelCheckReport): string {
  const mark = { ok: '[ok]  ', fail: '[FAIL]', skipped: '[skip]' };
  const lines = [`Server: ${r.baseUrl}`, `Model:  ${r.model ?? '(none)'}`, ''];
  for (const c of r.checks) lines.push(`${mark[c.verdict]} ${c.name.padEnd(13)} ${c.detail}`);
  lines.push('', 'Suggested values for config/model-profile.yaml:', suggestedProfile(r));
  return lines.join('\n');
}

export function suggestedProfile(r: ModelCheckReport): string {
  return [
    `  model.id: ${r.model ?? ''}`,
    `  limits.context_tokens: ${r.contextReported ?? '(not reported; ask the server owner)'}`,
    `  capabilities.tool_calling: ${r.capabilities.tool_calling}`,
    `  capabilities.structured_json_output: ${r.capabilities.structured_json_output}`,
  ].join('\n');
}

/** Reads the few values qa model-check needs from the flat model profile template (no YAML library needed). */
export function readProfileBasics(text: string): { baseUrl?: string; apiKeyEnv?: string; model?: string } {
  const out: { baseUrl?: string; apiKeyEnv?: string; model?: string } = {};
  let section = '';
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const trimmed = line.trimStart();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    if (line.length === trimmed.length && trimmed.endsWith(':')) {
      section = trimmed.slice(0, -1);
      continue;
    }
    const colon = trimmed.indexOf(':');
    if (colon === -1) continue;
    const key = trimmed.slice(0, colon).trim();
    let value = trimmed.slice(colon + 1).trim();
    const comment = value.indexOf(' #');
    if (comment !== -1) value = value.slice(0, comment).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (value === '') continue;
    if (section === 'provider' && key === 'base_url') out.baseUrl = value;
    if (section === 'provider' && key === 'api_key_env') out.apiKeyEnv = value;
    if (section === 'model' && key === 'id') out.model = value;
  }
  return out;
}
