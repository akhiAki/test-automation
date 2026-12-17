import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { formatReport, readProfileBasics, reportedContext, runModelCheck, stripThinking } from '../src/lib/modelcheck.ts';

interface Behavior {
  tools?: boolean;
  requireKey?: string;
  thinking?: boolean;
  wrongJson?: boolean;
  forgetNeedle?: boolean;
}

function reply(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function chatReply(content: string, extra: Record<string, unknown> = {}): unknown {
  return { choices: [{ message: { role: 'assistant', content, ...extra } }], usage: { prompt_tokens: 30, completion_tokens: 10 } };
}

async function withServer(behavior: Behavior, fn: (baseUrl: string) => Promise<void>): Promise<void> {
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      if (behavior.requireKey !== undefined && req.headers.authorization !== `Bearer ${behavior.requireKey}`) {
        reply(res, 401, { error: { message: 'invalid api key' } });
        return;
      }
      if (req.method === 'GET' && req.url === '/v1/models') {
        reply(res, 200, { data: [{ id: 'qwen-test', max_model_len: 131072, context_length: 131072, max_context_length: 101372, limit: { context: 131072, output: 131064 } }] });
        return;
      }
      if (req.method === 'POST' && req.url === '/v1/chat/completions') {
        const body = JSON.parse(raw) as { messages: Array<{ content: string }>; tools?: unknown[] };
        const text = body.messages[body.messages.length - 1]?.content ?? '';
        if (body.tools !== undefined) {
          if (behavior.tools === false) reply(res, 400, { error: { message: 'tools are not supported' } });
          else reply(res, 200, chatReply('', { tool_calls: [{ function: { name: 'add_numbers', arguments: '{"a":17,"b":25}' } }] }));
        } else if (text.includes('JSON object')) {
          reply(res, 200, chatReply(behavior.wrongJson === true ? 'Sure! Here you go.' : '```json\n{"ok": true, "n": 3}\n```'));
        } else if (text.includes('secret word')) {
          reply(res, 200, chatReply(behavior.forgetNeedle === true ? 'I do not know' : 'PINEAPPLE-7'));
        } else {
          reply(res, 200, chatReply(behavior.thinking === true ? '<think>The user wants OK.</think>OK' : 'OK', behavior.thinking === true ? { reasoning_content: 'thinking' } : {}));
        }
        return;
      }
      reply(res, 404, { error: { message: 'not found' } });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  try {
    await fn(`http://127.0.0.1:${port}/v1`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const base = { timeoutMs: 5000, tools: true };

test('a healthy server passes every check and reports the smallest context size', async () => {
  await withServer({}, async (baseUrl) => {
    const report = await runModelCheck({ ...base, baseUrl, longPromptTokens: 200 });
    assert.equal(report.exitCode, 0);
    assert.equal(report.model, 'qwen-test');
    assert.equal(report.contextReported, 101372);
    assert.deepEqual(report.capabilities, { tool_calling: 'yes', structured_json_output: 'yes' });
    assert.deepEqual(report.checks.map((c) => c.verdict), ['ok', 'ok', 'ok', 'ok', 'ok', 'ok']);
    assert.match(formatReport(report), /context_tokens: 101372/);
  });
});

test('a server that rejects tools is reported as not supporting tool calling', async () => {
  await withServer({ tools: false }, async (baseUrl) => {
    const report = await runModelCheck({ ...base, baseUrl });
    assert.equal(report.exitCode, 1);
    assert.equal(report.capabilities.tool_calling, 'no');
    assert.equal(report.capabilities.structured_json_output, 'yes');
  });
});

test('the tool test can be skipped', async () => {
  await withServer({}, async (baseUrl) => {
    const report = await runModelCheck({ ...base, baseUrl, tools: false });
    assert.equal(report.checks.find((c) => c.name === 'tool calling')?.verdict, 'skipped');
    assert.equal(report.capabilities.tool_calling, 'unknown');
    assert.equal(report.exitCode, 0);
  });
});

test('a missing API key gives a clear hint and exit code 3', async () => {
  await withServer({ requireKey: 'secret' }, async (baseUrl) => {
    const report = await runModelCheck({ ...base, baseUrl, model: 'qwen-test' });
    assert.equal(report.exitCode, 3);
    assert.match(report.checks[0]?.detail ?? '', /API key/);
  });
});

test('the API key is sent as a bearer token', async () => {
  await withServer({ requireKey: 'secret' }, async (baseUrl) => {
    const report = await runModelCheck({ ...base, baseUrl, apiKey: 'secret' });
    assert.equal(report.exitCode, 0);
  });
});

test('an unreachable server gives exit code 3 and names the reason', async () => {
  let closedUrl = '';
  await withServer({}, async (baseUrl) => {
    closedUrl = baseUrl;
  });
  const report = await runModelCheck({ ...base, baseUrl: closedUrl, model: 'qwen-test' });
  assert.equal(report.exitCode, 3);
  assert.match(report.checks[0]?.detail ?? '', /ECONNREFUSED/);
});

test('thinking blocks are removed before the answer is checked', async () => {
  await withServer({ thinking: true }, async (baseUrl) => {
    const report = await runModelCheck({ ...base, baseUrl });
    const chat = report.checks.find((c) => c.name === 'chat');
    assert.equal(chat?.verdict, 'ok');
    assert.match(chat?.detail ?? '', /reasoning/);
  });
});

test('a model that ignores the JSON request or forgets the start of a long prompt is flagged', async () => {
  await withServer({ wrongJson: true, forgetNeedle: true }, async (baseUrl) => {
    const report = await runModelCheck({ ...base, baseUrl, longPromptTokens: 100 });
    assert.equal(report.exitCode, 1);
    assert.equal(report.checks.find((c) => c.name === 'json answer')?.verdict, 'fail');
    assert.equal(report.checks.find((c) => c.name === 'long prompt')?.verdict, 'fail');
  });
});

test('a requested model that is not listed is reported but still tried', async () => {
  await withServer({}, async (baseUrl) => {
    const report = await runModelCheck({ ...base, baseUrl, model: 'other-model' });
    assert.equal(report.checks.find((c) => c.name === 'model listed')?.verdict, 'fail');
    assert.equal(report.checks.find((c) => c.name === 'chat')?.verdict, 'ok');
  });
});

test('helpers: thinking removal, context size and profile reading', () => {
  assert.equal(stripThinking('<think>a</think>OK'), 'OK');
  assert.equal(stripThinking('<think>never closed'), '');
  assert.equal(reportedContext({ max_model_len: 131072, limit: { context: 65536 } }), 65536);
  assert.equal(reportedContext({ id: 'x' }), null);

  const profile = [
    '# comment',
    'profile_name: lan-primary',
    'provider:',
    '  base_url: "http://host:8000/v1"   # the server',
    '  api_key_env: "QA_MODEL_API_KEY"',
    'model:',
    "  id: 'qwen-test'",
    '  display_name: ""',
    'limits:',
    '  context_tokens: 32768',
    '',
  ].join('\n');
  assert.deepEqual(readProfileBasics(profile), { baseUrl: 'http://host:8000/v1', apiKeyEnv: 'QA_MODEL_API_KEY', model: 'qwen-test' });
  assert.deepEqual(readProfileBasics('model:\n  id: ""\n'), {});
});
