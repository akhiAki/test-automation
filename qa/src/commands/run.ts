import { parseArgs } from 'node:util';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { quote, runCommand } from '../lib/proc.ts';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..');

export const RUN_HELP = `qa run - run a project's Playwright suite and save the raw results

Usage: qa run --project <path> [options] [-- <extra playwright args>]

Options:
  --project <path>      Target project folder (must contain package.json)   [required]
  --grep <pattern>      Only run tests whose title matches the pattern
  --pw-project <name>   Playwright project name (passed as --project)
  --out <dir>           Output folder (default: <repo>/runs/<timestamp>)
  --timeout-min <n>     Stop the run after n minutes (default: 60)
  --dry-run             Print what would run, then exit without running anything
  -h, --help            Show this help

Exit codes: 0 all passed, 1 test failures, 2 usage error,
            3 infrastructure problem (timeout, crash, no results file).

The project's own .env / Playwright config supply the staging URL. This command never
reads or prints them.
`;

function stamp(d: Date = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function git(project: string, args: string[]): string | null {
  const r = spawnSync('git', ['-C', project, ...args], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

function playwrightVersion(project: string): string | null {
  const file = join(project, 'node_modules', '@playwright', 'test', 'package.json');
  if (!existsSync(file)) return null;
  try {
    return (JSON.parse(readFileSync(file, 'utf8')) as { version?: string }).version ?? null;
  } catch {
    return null;
  }
}

export async function runCli(args: string[]): Promise<number> {
  const dd = args.indexOf('--');
  const own = dd === -1 ? args : args.slice(0, dd);
  const extra = dd === -1 ? [] : args.slice(dd + 1);

  let values;
  try {
    ({ values } = parseArgs({
      args: own,
      allowPositionals: false,
      options: {
        project: { type: 'string' },
        grep: { type: 'string' },
        'pw-project': { type: 'string' },
        out: { type: 'string' },
        'timeout-min': { type: 'string' },
        'dry-run': { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (error) {
    console.error(`qa run: ${(error as Error).message}\n`);
    console.error(RUN_HELP);
    return 2;
  }

  if (values.help === true) {
    console.log(RUN_HELP);
    return 0;
  }
  if (values.project === undefined) {
    console.error('qa run: --project is required.\n');
    console.error(RUN_HELP);
    return 2;
  }

  const project = resolve(values.project);
  if (!existsSync(join(project, 'package.json'))) {
    console.error(`qa run: no package.json found in ${project}`);
    return 2;
  }

  const timeoutMin = Number(values['timeout-min'] ?? '60');
  if (!Number.isFinite(timeoutMin) || timeoutMin <= 0) {
    console.error('qa run: --timeout-min must be a positive number.');
    return 2;
  }

  const outDir = resolve(values.out ?? join(REPO_ROOT, 'runs', stamp()));
  const resultsFile = join(outDir, 'results.json');
  const artifactsDir = join(outDir, 'artifacts');

  const parts = ['yarn', 'playwright', 'test', '--reporter=list,json,html', '--output', artifactsDir];
  if (values.grep !== undefined) parts.push('--grep', values.grep);
  if (values['pw-project'] !== undefined) parts.push('--project', values['pw-project']);
  parts.push(...extra);
  const command = parts.map(quote).join(' ');

  const env = {
    PLAYWRIGHT_JSON_OUTPUT_NAME: resultsFile,
    PLAYWRIGHT_HTML_OPEN: 'never',
    PLAYWRIGHT_HTML_REPORT: join(outDir, 'html-report'),
  };

  console.log(`Project:  ${project}`);
  console.log(`Run dir:  ${outDir}`);
  console.log(`Command:  ${command}`);
  if (values['dry-run'] === true) {
    console.log('\nDry run: nothing was executed.');
    return 0;
  }

  mkdirSync(outDir, { recursive: true });
  const startedAt = new Date();
  const result = await runCommand({
    command,
    cwd: project,
    env,
    logFile: join(outDir, 'playwright.log'),
    timeoutMs: timeoutMin * 60_000,
  });

  const hasResults = existsSync(resultsFile);
  let code: number;
  if (result.timedOut || result.exitCode === null || !hasResults) code = 3;
  else if (result.exitCode === 0) code = 0;
  else if (result.exitCode === 1) code = 1;
  else code = 3;

  const meta = {
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    durationSeconds: Math.round(result.durationMs / 100) / 10,
    project,
    command,
    playwrightExitCode: result.exitCode,
    timedOut: result.timedOut,
    resultsFileFound: hasResults,
    qaExitCode: code,
    node: process.version,
    playwrightVersion: playwrightVersion(project),
    git: {
      branch: git(project, ['rev-parse', '--abbrev-ref', 'HEAD']),
      commit: git(project, ['rev-parse', '--short', 'HEAD']),
      dirty: (git(project, ['status', '--porcelain']) ?? '') !== '',
    },
  };
  writeFileSync(join(outDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');

  const label = ['all tests passed', 'test failures', 'usage error', 'infrastructure problem'][code];
  console.log(`\nqa run finished: ${label} (exit ${code}) in ${meta.durationSeconds}s`);
  if (!hasResults) console.log('No results.json was produced; see playwright.log in the run dir.');
  if (result.timedOut) console.log(`The run was stopped after ${timeoutMin} minutes.`);
  console.log(`Run dir: ${outDir}`);
  return code;
}
