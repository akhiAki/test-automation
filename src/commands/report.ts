import { parseArgs } from 'node:util';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseAnyResults } from '../lib/parse-any.ts';
import { renderHtml, renderMarkdown } from '../lib/report.ts';
import type { RunMeta } from '../lib/report.ts';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..');

export const REPORT_HELP = `qa report - build a readable report from a saved run

Usage: qa report [options]

Works for runs made by qa run (Playwright) and qa pytest.

Options:
  --run <dir>       Run folder containing results.json (default: the newest one in <repo>/runs)
  --out <dir>       Where to write the report (default: the run folder)
  --format <list>   Comma-separated: md, html (default: md,html)
  -h, --help        Show this help

Exit codes: 0 ok, 2 usage error, 3 results file missing or unreadable.
`;

function latestRun(): string | null {
  const runs = join(REPO_ROOT, 'runs');
  if (!existsSync(runs)) return null;
  const names = readdirSync(runs, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(runs, d.name, 'results.json')))
    .map((d) => d.name)
    .sort();
  const last = names.at(-1);
  return last === undefined ? null : join(runs, last);
}

export async function reportCli(args: string[]): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      allowPositionals: false,
      options: {
        run: { type: 'string' },
        out: { type: 'string' },
        format: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (error) {
    console.error(`qa report: ${(error as Error).message}\n`);
    console.error(REPORT_HELP);
    return 2;
  }

  if (values.help === true) {
    console.log(REPORT_HELP);
    return 0;
  }

  const formats = (values.format ?? 'md,html').split(',').map((f) => f.trim());
  if (formats.some((f) => f !== 'md' && f !== 'html')) {
    console.error('qa report: --format accepts only md and html.');
    return 2;
  }

  const runDir = values.run !== undefined ? resolve(values.run) : latestRun();
  if (runDir === null) {
    console.error('qa report: no run found. Run qa run or qa pytest first, or pass --run <dir>.');
    return 3;
  }
  const resultsFile = join(runDir, 'results.json');
  if (!existsSync(resultsFile)) {
    console.error(`qa report: ${resultsFile} not found.`);
    return 3;
  }

  let run;
  try {
    run = parseAnyResults(JSON.parse(readFileSync(resultsFile, 'utf8')));
  } catch (error) {
    console.error(`qa report: cannot read results.json: ${(error as Error).message}`);
    return 3;
  }

  let meta: RunMeta | null = null;
  const metaFile = join(runDir, 'meta.json');
  if (existsSync(metaFile)) {
    try {
      meta = JSON.parse(readFileSync(metaFile, 'utf8')) as RunMeta;
    } catch {
      meta = null;
    }
  }

  const outDir = resolve(values.out ?? runDir);
  const input = { run, meta, outDir };
  if (formats.includes('md')) {
    writeFileSync(join(outDir, 'report.md'), renderMarkdown(input), 'utf8');
    console.log(`Wrote ${join(outDir, 'report.md')}`);
  }
  if (formats.includes('html')) {
    writeFileSync(join(outDir, 'report.html'), renderHtml(input), 'utf8');
    console.log(`Wrote ${join(outDir, 'report.html')}`);
  }
  const c = run.counts;
  console.log(`Passed ${c.passed}, failed ${c.failed}, flaky ${c.flaky}, skipped ${c.skipped}, total ${c.total}`);
  return 0;
}
