import { readFileSync } from 'node:fs';
import { RUN_HELP, runCli } from './commands/run.ts';

const pkg = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { version: string };

const HELP = `qa - QA automation CLI (version ${pkg.version})

Usage: qa <command> [options]

Commands:
  run       Run the Playwright suite and save raw results
  report    Build a readable report from saved results      (planned: T8c)
  version   Print the version
  help      Show this help

Run "qa run --help" for the options of a command.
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
  if (first === 'run') {
    return runCli(rest);
  }
  if (first === 'report') {
    console.error('qa report: not implemented yet.');
    return 2;
  }

  console.error(`Unknown command: ${first}\n`);
  console.error(HELP);
  void RUN_HELP;
  return 2;
}

process.exitCode = await main(process.argv.slice(2));
