import { readFileSync } from 'node:fs';
import { runCli } from './commands/run.ts';
import { pytestCli } from './commands/pytest.ts';
import { reportCli } from './commands/report.ts';
import { syncCli } from './commands/sync.ts';
import { changesCli } from './commands/changes.ts';
import { duCli } from './commands/du.ts';
import { cleanCli } from './commands/clean.ts';
import { pruneCli } from './commands/prune.ts';
import { modelCheckCli } from './commands/model-check.ts';

const pkg = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { version: string };

const HELP = `qa - QA automation CLI (version ${pkg.version})

Usage: qa <command> [options]

Commands:
  run          Run a Playwright suite and save raw results
  pytest       Run a Django/pytest backend suite (own virtual environment) and save results
  report       Build a readable report (Markdown and HTML) from a saved run
  sync         Fast-forward a project's develop branch and record what changed
  changes      Summarize changes since the last reviewed commit and find missing tests
  du           Show disk usage of runs, projects and tools
  clean        Remove rebuildable files of one project (virtual environment, node_modules, work trees)
  prune        Delete old run folders and old update backups
  model-check  Test an OpenAI-compatible model server (models, chat, tool calling, JSON, long prompt)
  version      Print the version
  help         Show this help

Run "qa <command> --help" for the options of a command.
`;

async function main(argv: string[]): Promise<number> {
  const [first, ...rest] = argv;

  if (first === undefined || first === 'help' || first === '--help' || first === '-h') {
    console.log(HELP);
    return 0;
  }
  if (first === 'version' || first === '--version' || first === '-v') {
    console.log(pkg.version);
    return 0;
  }
  if (first === 'run') return runCli(rest);
  if (first === 'pytest') return pytestCli(rest);
  if (first === 'report') return reportCli(rest);
  if (first === 'sync') return syncCli(rest);
  if (first === 'changes') return changesCli(rest);
  if (first === 'du') return duCli(rest);
  if (first === 'clean') return cleanCli(rest);
  if (first === 'prune') return pruneCli(rest);
  if (first === 'model-check') return modelCheckCli(rest);

  console.error(`Unknown command: ${first}\n`);
  console.error(HELP);
  return 2;
}

process.exitCode = await main(process.argv.slice(2));
