import { parseArgs } from 'node:util';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { dirSize, formatBytes } from '../lib/fsutil.ts';
import { TOOL_ROOT } from '../lib/runinfo.ts';
import { parseRunStamp } from './prune.ts';

export const DU_HELP = `qa du - show how much disk space the tool and its projects use

Usage: qa du [options]

Options:
  --root <dir>          Tool root (default: the folder this tool is installed in)
  --projects-dir <dir>  Projects folder (default: <root>/projects)
  --json                Print the result as JSON
  -h, --help            Show this help

Exit codes: 0 ok, 2 usage error.
`;

const CATEGORIES = ['runs', 'reports', 'projects', 'tools', 'docs-library', 'releases', 'node_modules'];
const PROJECT_PARTS = ['repo', 'work', '.venv', 'state'];

export interface Category {
  name: string;
  bytes: number;
  files: number;
}

export interface ProjectUsage {
  name: string;
  total: number;
  parts: Record<string, number>;
}

export interface DuReport {
  root: string;
  total: number;
  categories: Category[];
  runs: { count: number; oldest: string | null; newest: string | null; special: Record<string, number> };
  projects: ProjectUsage[];
}

function subdirs(path: string): string[] {
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
}

export function measure(root: string, projectsDir: string = join(root, 'projects')): DuReport {
  const categories: Category[] = CATEGORIES.map((name) => {
    const size = dirSize(name === 'projects' ? projectsDir : join(root, name));
    return { name, bytes: size.bytes, files: size.files };
  });

  const runNames = subdirs(join(root, 'runs')).filter((n) => parseRunStamp(n) !== null).sort();
  const special: Record<string, number> = {};
  for (const name of ['_state', '_venv']) {
    const size = dirSize(join(root, 'runs', name)).bytes;
    if (size > 0) special[name] = size;
  }

  const projects: ProjectUsage[] = subdirs(projectsDir)
    .filter((n) => n !== '.git')
    .sort()
    .map((name) => {
      const dir = join(projectsDir, name);
      const parts: Record<string, number> = {};
      let known = 0;
      for (const part of PROJECT_PARTS) {
        parts[part] = dirSize(join(dir, part)).bytes;
        known += parts[part] ?? 0;
      }
      const total = dirSize(dir).bytes;
      parts.other = Math.max(0, total - known);
      return { name, total, parts };
    });

  return {
    root,
    total: categories.reduce((sum, c) => sum + c.bytes, 0),
    categories,
    runs: { count: runNames.length, oldest: runNames[0] ?? null, newest: runNames.at(-1) ?? null, special },
    projects,
  };
}

export async function duCli(args: string[]): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      allowPositionals: false,
      options: {
        root: { type: 'string' },
        'projects-dir': { type: 'string' },
        json: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (error) {
    console.error(`qa du: ${(error as Error).message}\n`);
    console.error(DU_HELP);
    return 2;
  }
  if (values.help === true) {
    console.log(DU_HELP);
    return 0;
  }

  const root = resolve(values.root ?? TOOL_ROOT);
  const report = measure(root, values['projects-dir'] === undefined ? undefined : resolve(values['projects-dir']));
  if (values.json === true) {
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }

  console.log(`Disk usage under ${root} (total ${formatBytes(report.total)})\n`);
  for (const c of report.categories) console.log(`  ${c.name.padEnd(14)} ${formatBytes(c.bytes).padStart(10)}  ${c.files} files`);
  console.log(`\nRuns: ${report.runs.count}${report.runs.oldest ? ` (${report.runs.oldest} .. ${report.runs.newest})` : ''}`);
  for (const [name, bytes] of Object.entries(report.runs.special)) console.log(`  runs/${name}: ${formatBytes(bytes)}`);
  if (report.projects.length > 0) {
    console.log('\nProjects:');
    for (const p of report.projects) {
      const detail = Object.entries(p.parts)
        .filter(([, bytes]) => bytes > 0)
        .map(([part, bytes]) => `${part} ${formatBytes(bytes)}`)
        .join(', ');
      console.log(`  ${p.name.padEnd(20)} ${formatBytes(p.total).padStart(10)}  ${detail}`);
    }
  }
  console.log('\nReclaim space with: qa clean (dependencies, work trees) and qa prune (old runs and update backups).');
  return 0;
}
