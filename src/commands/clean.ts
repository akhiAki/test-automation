import { parseArgs } from 'node:util';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { dirSize, formatBytes } from '../lib/fsutil.ts';
import { git } from '../lib/git.ts';
import { resolveProjectDir } from '../lib/projects.ts';
import { TOOL_ROOT } from '../lib/runinfo.ts';

export const CLEAN_HELP = `qa clean - remove rebuildable files of one project (dependencies and work trees)

Usage: qa clean --project <name|path> [options]

Options:
  --project <name|path>  Project name (looked up in the projects folder) or path to projects/<name>  [required]
  --projects-dir <dir>   Projects folder (default: <tool root>/projects)
  --target <list>        Comma-separated: venv, node-modules, work, all (default: all)
  --force                Also remove work trees with uncommitted changes
  --yes                  Actually delete; without it only the plan is shown
  --json                 Print the plan as JSON
  -h, --help             Show this help

Targets: venv = <project>/.venv (must contain pyvenv.cfg); node-modules = node_modules folders in
repo/ and its first-level subfolders; work = git worktrees under <project>/work (removed with
git worktree remove; their branches and commits stay in repo/). Project state, profile, context
and the clone itself are never touched. Exit codes: 0 ok, 2 usage error, 3 some removals failed.
`;

export type CleanTarget = 'venv' | 'node-modules' | 'work';
const ALL_TARGETS: CleanTarget[] = ['venv', 'node-modules', 'work'];

export interface CleanItem {
  target: CleanTarget;
  path: string;
  bytes: number;
  action: 'remove' | 'skip';
  reason?: string;
}

export interface CleanPlan {
  projectDir: string;
  repoDir: string;
  items: CleanItem[];
}

function inside(parent: string, child: string): boolean {
  const p = resolve(parent) + sep;
  return resolve(child).startsWith(p);
}

function worktreesUnder(repoDir: string, workDir: string): string[] {
  const listed = git(repoDir, ['worktree', 'list', '--porcelain']);
  if (!listed.ok) return [];
  return listed.stdout
    .split('\n')
    .filter((line) => line.startsWith('worktree '))
    .map((line) => resolve(line.slice('worktree '.length).trim()))
    .filter((path) => inside(workDir, path));
}

export function planClean(projectDir: string, targets: CleanTarget[], force: boolean): CleanPlan {
  const repoDir = join(projectDir, 'repo');
  const items: CleanItem[] = [];
  const add = (target: CleanTarget, path: string, action: 'remove' | 'skip', reason?: string): void => {
    items.push({ target, path, bytes: dirSize(path).bytes, action, ...(reason === undefined ? {} : { reason }) });
  };

  if (targets.includes('venv')) {
    const venv = join(projectDir, '.venv');
    if (existsSync(venv)) {
      if (existsSync(join(venv, 'pyvenv.cfg'))) add('venv', venv, 'remove');
      else add('venv', venv, 'skip', 'not a virtual environment (no pyvenv.cfg)');
    }
  }

  if (targets.includes('node-modules') && existsSync(repoDir)) {
    const candidates = [join(repoDir, 'node_modules')];
    for (const entry of readdirSync(repoDir, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name !== 'node_modules' && entry.name !== '.git') {
        candidates.push(join(repoDir, entry.name, 'node_modules'));
      }
    }
    for (const path of candidates) if (existsSync(path)) add('node-modules', path, 'remove');
  }

  if (targets.includes('work') && existsSync(repoDir)) {
    for (const path of worktreesUnder(repoDir, join(projectDir, 'work'))) {
      const dirty = git(path, ['status', '--porcelain']).out;
      if (dirty !== '' && !force) add('work', path, 'skip', 'uncommitted changes (use --force to remove anyway)');
      else add('work', path, 'remove');
    }
  }
  return { projectDir, repoDir, items };
}

export function executeClean(plan: CleanPlan, force: boolean): { removed: string[]; failed: Array<{ path: string; error: string }> } {
  const removed: string[] = [];
  const failed: Array<{ path: string; error: string }> = [];
  let touchedWork = false;
  for (const item of plan.items.filter((i) => i.action === 'remove')) {
    try {
      if (item.target === 'work') {
        touchedWork = true;
        const result = git(plan.repoDir, ['worktree', 'remove', ...(force ? ['--force'] : []), item.path]);
        if (!result.ok) throw new Error(result.err);
      } else {
        rmSync(item.path, { recursive: true, force: true, maxRetries: 3 });
      }
      removed.push(item.path);
    } catch (error) {
      failed.push({ path: item.path, error: (error as Error).message });
    }
  }
  if (touchedWork) git(plan.repoDir, ['worktree', 'prune']);
  return { removed, failed };
}

export async function cleanCli(args: string[]): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      allowPositionals: false,
      options: {
        project: { type: 'string' },
        'projects-dir': { type: 'string' },
        target: { type: 'string' },
        force: { type: 'boolean' },
        yes: { type: 'boolean' },
        json: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (error) {
    console.error(`qa clean: ${(error as Error).message}\n`);
    console.error(CLEAN_HELP);
    return 2;
  }
  if (values.help === true) {
    console.log(CLEAN_HELP);
    return 0;
  }
  if (values.project === undefined) {
    console.error('qa clean: --project is required.\n');
    console.error(CLEAN_HELP);
    return 2;
  }

  const requested = (values.target ?? 'all').split(',').map((t) => t.trim());
  const targets: CleanTarget[] = [];
  for (const t of requested) {
    if (t === 'all') targets.push(...ALL_TARGETS);
    else if (t === 'venv' || t === 'node-modules' || t === 'work') targets.push(t);
    else {
      console.error(`qa clean: unknown target ${t}. Use venv, node-modules, work or all.`);
      return 2;
    }
  }

  const projectsDir = resolve(values['projects-dir'] ?? join(TOOL_ROOT, 'projects'));
  const projectDir = resolveProjectDir(values.project, projectsDir);
  if (!existsSync(projectDir)) {
    console.error(`qa clean: project folder not found: ${projectDir}`);
    return 2;
  }

  const force = values.force === true;
  const plan = planClean(projectDir, [...new Set(targets)], force);
  const removable = plan.items.filter((i) => i.action === 'remove');
  const bytes = removable.reduce((sum, i) => sum + i.bytes, 0);

  if (values.json === true) {
    console.log(JSON.stringify({ ...plan, bytes, applied: values.yes === true }, null, 2));
  } else if (plan.items.length === 0) {
    console.log('Nothing to clean.');
  } else {
    console.log(`${values.yes === true ? 'Removing' : 'Would remove'} ${removable.length} item(s), ${formatBytes(bytes)}, in ${projectDir}:`);
    for (const i of plan.items) {
      console.log(`  ${i.action === 'remove' ? 'remove' : 'skip  '} ${i.target.padEnd(12)} ${formatBytes(i.bytes).padStart(10)}  ${i.path}${i.reason ? `  (${i.reason})` : ''}`);
    }
  }
  if (values.yes !== true) {
    if (removable.length > 0 && values.json !== true) console.log('\nNothing was removed. Run again with --yes to remove.');
    return 0;
  }

  const result = executeClean(plan, force);
  for (const f of result.failed) console.error(`Could not remove ${f.path}: ${f.error}`);
  if (values.json !== true) console.log(`Removed ${result.removed.length} item(s).`);
  return result.failed.length > 0 ? 3 : 0;
}
