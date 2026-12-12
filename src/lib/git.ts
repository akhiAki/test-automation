import { spawnSync } from 'node:child_process';

export interface GitResult {
  ok: boolean;
  code: number | null;
  /** Raw standard output. */
  stdout: string;
  /** Trimmed standard output. */
  out: string;
  err: string;
}

/** Run git inside a repository. The tool only ever uses read-only commands plus fetch and fast-forward merge. */
export function git(repo: string, args: string[]): GitResult {
  const r = spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const stdout = r.stdout ?? '';
  return { ok: r.status === 0, code: r.status, stdout, out: stdout.trim(), err: (r.stderr ?? '').trim() };
}

export function isGitRepo(repo: string): boolean {
  return git(repo, ['rev-parse', '--is-inside-work-tree']).out === 'true';
}

/** True when `ancestor` is reachable from `descendant` (or they are the same commit). */
export function isAncestor(repo: string, ancestor: string, descendant: string): boolean {
  return git(repo, ['merge-base', '--is-ancestor', ancestor, descendant]).code === 0;
}
