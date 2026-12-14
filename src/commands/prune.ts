import { parseArgs } from 'node:util';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { dirSize, formatBytes } from '../lib/fsutil.ts';
import { TOOL_ROOT } from '../lib/runinfo.ts';

export const PRUNE_HELP = `qa prune - delete old run folders and old update backups

Usage: qa prune [options]

Options:
  --root <dir>         Tool root (default: the folder this tool is installed in)
  --keep-days <n>      Keep runs newer than n days (default: 90)
  --keep-last <n>      Always keep the newest n runs, whatever their age (default: 10)
  --keep-backups <n>   Keep the newest n files releases/backup-*.zip (default: 5)
  --yes                Actually delete; without it only the plan is shown
  --json               Print the plan as JSON
  -h, --help           Show this help

Only folders named like a run (YYYYMMDD-HHMMSS) under runs/ and files named backup-*.zip under
releases/ are ever touched. Project state (runs/_state), virtual environments and everything else stay.
Exit codes: 0 ok, 2 usage error, 3 some deletions failed.
`;

const DAY_MS = 86_400_000;

/** Parse a run folder name (YYYYMMDD-HHMMSS, local time). Returns null for any other name. */
export function parseRunStamp(name: string): Date | null {
  if (name.length !== 15 || name[8] !== '-') return null;
  const digits = name.slice(0, 8) + name.slice(9);
  for (const ch of digits) if (ch < '0' || ch > '9') return null;
  const part = (from: number, to: number): number => Number(digits.slice(from, to));
  const date = new Date(part(0, 4), part(4, 6) - 1, part(6, 8), part(8, 10), part(10, 12), part(12, 14));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Runs older than keepDays that are not among the newest keepLast. */
export function selectRunsToPrune(names: string[], now: Date, keepDays: number, keepLast: number): string[] {
  const dated: Array<{ name: string; time: number }> = [];
  for (const name of names) {
    const date = parseRunStamp(name);
    if (date !== null) dated.push({ name, time: date.getTime() });
  }
  dated.sort((a, b) => b.time - a.time);
  const cutoff = now.getTime() - keepDays * DAY_MS;
  return dated.filter((run, index) => index >= keepLast && run.time < cutoff).map((run) => run.name);
}

/** backup-<version>-<YYYYMMDD-HHMMSS>.zip: everything except the newest `keep`. */
export function selectBackupsToPrune(names: string[], keep: number): string[] {
  const backups = names.filter((n) => n.startsWith('backup-') && n.endsWith('.zip'));
  const stampOf = (n: string): string => n.slice(-19, -4);
  backups.sort((a, b) => stampOf(b).localeCompare(stampOf(a)));
  return backups.slice(keep);
}

export interface PruneItem {
  kind: 'run' | 'backup';
  name: string;
  path: string;
  bytes: number;
}

export interface PruneOptions {
  root: string;
  keepDays: number;
  keepLast: number;
  keepBackups: number;
  now?: Date;
}

export function planPrune(o: PruneOptions): PruneItem[] {
  const items: PruneItem[] = [];
  const runsDir = join(o.root, 'runs');
  if (existsSync(runsDir)) {
    const names = readdirSync(runsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    for (const name of selectRunsToPrune(names, o.now ?? new Date(), o.keepDays, o.keepLast)) {
      const path = join(runsDir, name);
      items.push({ kind: 'run', name, path, bytes: dirSize(path).bytes });
    }
  }
  const releasesDir = join(o.root, 'releases');
  if (existsSync(releasesDir)) {
    const names = readdirSync(releasesDir, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name);
    for (const name of selectBackupsToPrune(names, o.keepBackups)) {
      const path = join(releasesDir, name);
      items.push({ kind: 'backup', name, path, bytes: dirSize(path).bytes });
    }
  }
  return items;
}

export function executePrune(items: PruneItem[]): { removed: string[]; failed: Array<{ path: string; error: string }> } {
  const removed: string[] = [];
  const failed: Array<{ path: string; error: string }> = [];
  for (const item of items) {
    try {
      rmSync(item.path, { recursive: true, force: true, maxRetries: 3 });
      removed.push(item.path);
    } catch (error) {
      failed.push({ path: item.path, error: (error as Error).message });
    }
  }
  return { removed, failed };
}

function count(value: string | undefined, fallback: number): number | null {
  const n = Number(value ?? fallback);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

export async function pruneCli(args: string[]): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      allowPositionals: false,
      options: {
        root: { type: 'string' },
        'keep-days': { type: 'string' },
        'keep-last': { type: 'string' },
        'keep-backups': { type: 'string' },
        yes: { type: 'boolean' },
        json: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (error) {
    console.error(`qa prune: ${(error as Error).message}\n`);
    console.error(PRUNE_HELP);
    return 2;
  }
  if (values.help === true) {
    console.log(PRUNE_HELP);
    return 0;
  }
  const keepDays = count(values['keep-days'], 90);
  const keepLast = count(values['keep-last'], 10);
  const keepBackups = count(values['keep-backups'], 5);
  if (keepDays === null || keepLast === null || keepBackups === null) {
    console.error('qa prune: --keep-days, --keep-last and --keep-backups must be whole numbers (0 or more).');
    return 2;
  }

  const items = planPrune({ root: resolve(values.root ?? TOOL_ROOT), keepDays, keepLast, keepBackups });
  const total = items.reduce((sum, i) => sum + i.bytes, 0);
  if (values.json === true) {
    console.log(JSON.stringify({ items, bytes: total, applied: values.yes === true }, null, 2));
  } else if (items.length === 0) {
    console.log('Nothing to prune.');
  } else {
    console.log(`${values.yes === true ? 'Deleting' : 'Would delete'} ${items.length} item(s), ${formatBytes(total)}:`);
    for (const i of items) console.log(`  ${i.kind.padEnd(7)} ${i.name}  ${formatBytes(i.bytes)}`);
  }
  if (values.yes !== true) {
    if (items.length > 0 && values.json !== true) console.log('\nNothing was deleted. Run again with --yes to delete.');
    return 0;
  }

  const result = executePrune(items);
  for (const f of result.failed) console.error(`Could not delete ${f.path}: ${f.error}`);
  if (values.json !== true) console.log(`Deleted ${result.removed.length} item(s).`);
  return result.failed.length > 0 ? 3 : 0;
}
