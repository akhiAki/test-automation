import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

/** Root folder of the QA tool (the repository root). */
export const TOOL_ROOT = resolve(import.meta.dirname, '..', '..');

export function stamp(d: Date = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export interface GitInfo {
  branch: string | null;
  commit: string | null;
  dirty: boolean;
}

function git(project: string, args: string[]): string | null {
  const r = spawnSync('git', ['-C', project, ...args], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

export function gitInfo(project: string): GitInfo {
  return {
    branch: git(project, ['rev-parse', '--abbrev-ref', 'HEAD']),
    commit: git(project, ['rev-parse', '--short', 'HEAD']),
    dirty: (git(project, ['status', '--porcelain']) ?? '') !== '',
  };
}
