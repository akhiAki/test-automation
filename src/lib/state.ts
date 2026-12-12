import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const TOOL_ROOT = resolve(import.meta.dirname, '..', '..');
const FILE = 'git-state.json';

export interface SyncRecord {
  from: string;
  to: string;
  at: string;
  commits: number;
}

export interface GitState {
  branch: string;
  /** Commit the repository was at after the last sync. */
  head: string;
  previousHead: string | null;
  /** Last commit whose changes were reviewed; `qa changes` starts from here. */
  reviewed: string | null;
  syncedAt: string;
  history: SyncRecord[];
}

/** First sight of a repository: everything up to `head` counts as the reviewed baseline. */
export function newState(branch: string, head: string, now: string): GitState {
  return { branch, head, previousHead: null, reviewed: head, syncedAt: now, history: [] };
}

/**
 * Default place for per-project state. In the standard layout (projects/<name>/repo) it is the
 * sibling folder projects/<name>/state. Otherwise it is runs/_state/<folder name> (git-ignored).
 */
export function defaultStateDir(repo: string): string {
  const abs = resolve(repo);
  if (basename(abs) === 'repo') return join(dirname(abs), 'state');
  return join(TOOL_ROOT, 'runs', '_state', basename(abs));
}

export function readState(stateDir: string): GitState | null {
  const file = join(stateDir, FILE);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as GitState;
  } catch {
    return null;
  }
}

export function writeState(stateDir: string, state: GitState): void {
  mkdirSync(stateDir, { recursive: true });
  writeFileSync(join(stateDir, FILE), `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}
