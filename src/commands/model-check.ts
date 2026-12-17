import { parseArgs, parseEnv } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { formatReport, readProfileBasics, runModelCheck } from '../lib/modelcheck.ts';

export const MODEL_CHECK_HELP = `qa model-check - test an OpenAI-compatible model server

Usage: qa model-check [--profile <file> | --base-url <url>] [options]

Options:
  --profile <file>          Read base_url, model id and api_key_env from config/model-profile.yaml
  --base-url <url>          Server base URL including /v1 (or set QA_MODEL_BASE_URL)
  --model <id>              Model id (default: the profile value, then the first model the server lists)
  --api-key-env <NAME>      Name of the environment variable that holds the API key (never the key itself)
  --env-file <file>         Also look for that variable in this KEY=VALUE file, for example config/.env (repeatable)
  --no-tools                Skip the tool-calling test
  --long-prompt-tokens <n>  Also send a prompt of about n tokens and check the model still sees its beginning
  --timeout-s <n>           Timeout per request in seconds (default: 120)
  --json                    Print the result as JSON
  -h, --help                Show this help

Checks: model list and reported context size, a plain chat answer with timing, tool calling,
a JSON answer, and (optionally) a long prompt. Exit codes: 0 all checks ok, 1 a capability check
failed, 2 usage error, 3 the server is unreachable or chat does not work.
`;

export async function modelCheckCli(args: string[]): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      allowPositionals: false,
      options: {
        profile: { type: 'string' },
        'base-url': { type: 'string' },
        model: { type: 'string' },
        'api-key-env': { type: 'string' },
        'env-file': { type: 'string', multiple: true },
        'no-tools': { type: 'boolean' },
        'long-prompt-tokens': { type: 'string' },
        'timeout-s': { type: 'string' },
        json: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (error) {
    console.error(`qa model-check: ${(error as Error).message}\n`);
    console.error(MODEL_CHECK_HELP);
    return 2;
  }
  if (values.help === true) {
    console.log(MODEL_CHECK_HELP);
    return 0;
  }

  let profile: { baseUrl?: string; apiKeyEnv?: string; model?: string } = {};
  if (values.profile !== undefined) {
    const file = resolve(values.profile);
    if (!existsSync(file)) {
      console.error(`qa model-check: profile not found: ${file}`);
      return 2;
    }
    profile = readProfileBasics(readFileSync(file, 'utf8'));
  }

  const baseUrl = values['base-url'] ?? profile.baseUrl ?? process.env.QA_MODEL_BASE_URL;
  if (baseUrl === undefined || baseUrl === '') {
    console.error('qa model-check: no server address. Pass --base-url or --profile, or set QA_MODEL_BASE_URL.\n');
    console.error(MODEL_CHECK_HELP);
    return 2;
  }
  const timeoutS = Number(values['timeout-s'] ?? '120');
  if (!Number.isFinite(timeoutS) || timeoutS <= 0) {
    console.error('qa model-check: --timeout-s must be a positive number.');
    return 2;
  }
  let longPromptTokens: number | undefined;
  if (values['long-prompt-tokens'] !== undefined) {
    longPromptTokens = Number(values['long-prompt-tokens']);
    if (!Number.isInteger(longPromptTokens) || longPromptTokens <= 0) {
      console.error('qa model-check: --long-prompt-tokens must be a positive whole number.');
      return 2;
    }
  }

  const fileVars: Record<string, string> = {};
  for (const f of values['env-file'] ?? []) {
    const file = resolve(f);
    if (!existsSync(file)) {
      console.error(`qa model-check: env file not found: ${file}`);
      return 2;
    }
    Object.assign(fileVars, parseEnv(readFileSync(file, 'utf8')));
  }
  const keyName = values['api-key-env'] ?? profile.apiKeyEnv;
  const apiKey = keyName === undefined ? undefined : (process.env[keyName] ?? fileVars[keyName]);
  if (keyName !== undefined && (apiKey === undefined || apiKey === '') && values.json !== true) {
    console.error(`Note: the variable ${keyName} is not set; continuing without an API key.`);
  }

  const report = await runModelCheck({
    baseUrl,
    model: values.model ?? profile.model,
    apiKey: apiKey === '' ? undefined : apiKey,
    timeoutMs: Math.round(timeoutS * 1000),
    tools: values['no-tools'] !== true,
    longPromptTokens,
  });

  console.log(values.json === true ? JSON.stringify(report, null, 2) : formatReport(report));
  return report.exitCode;
}
