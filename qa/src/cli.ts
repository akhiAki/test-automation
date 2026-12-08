import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { version: string };

const HELP = `qa - QA automation CLI (version ${pkg.version})

Usage: qa <command> [options]

Commands:
  run       Run the Playwright suite and save raw results   (planned: T8b)
  report    Build a readable report from saved results      (planned: T8c)
  version   Print the version
  help      Show this help
`;

function main(argv: string[]): number {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    strict: false,
    options: {
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });

  const command = positionals[0];

  if (values.version === true || command === 'version') {
    console.log(pkg.version);
    return 0;
  }
  if (values.help === true || command === undefined || command === 'help') {
    console.log(HELP);
    return 0;
  }
  if (command === 'run' || command === 'report') {
    console.error(`qa ${command}: not implemented yet.`);
    return 2;
  }

  console.error(`Unknown command: ${command}\n`);
  console.error(HELP);
  return 1;
}

process.exitCode = main(process.argv.slice(2));
