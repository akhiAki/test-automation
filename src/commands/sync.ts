import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { git, isAncestor, isGitRepo } from '../lib/git.ts';
import { isDependencyFile } from '../lib/classify.ts';
import { defaultStateDir, newState, readState, writeState } from '../lib/state.ts';

export const SYNC_HELP = `qa sync - bring a project's develop branch up to date (fast-forward only)

Usage: qa sync --project <path-to-repository> [options]

Options:
  --project <path>   The git repository (the clone in projects/<name>/repo)   [required]
  --branch <name>    Branch to follow (default: develop)
  --remote <name>    Remote name (default: origin)
  --state <dir>      Where to keep state (default: projects/<name>/state when the folder is
                     named repo, otherwise runs/_state/<folder name>)
  --dry-run          Fetch and report, but change nothing
  --json             Print the result as JSON only
  -h, --help         Show this help

The repository is never modified except by a fast-forward. The command stops (exit 3) when the
repository is on another branch, has local changes to tracked files, is ahead of the remote, or
the history diverged (for example after a force-push). Exit codes: 0 ok, 2 usage error, 3 blocked
or git problem.

The first sync records a baseline: changes are reported relative to it (see qa changes).
`;

export interface SyncOptions {
  repo: string;
  branch: string;
  remote: string;
  stateDir: string;
  dryRun: boolean;
}

export type SyncStatus = 'up-to-date' | 'updated' | 'would-update' | 'blocked';

export interface SyncResult {
  status: SyncStatus;
  message: string;
  branch: string;
  from: string | null;
  to: string | null;
  commits: number;
  dependencyFiles: string[];
  needsInstall: boolean;
}

function blocked(o: SyncOptions, message: string): SyncResult {
  return { status: 'blocked', message, branch: o.branch, from: null, to: null, commits: 0, dependencyFiles: [], needsInstall: false };
}

export function syncRepo(o: SyncOptions): SyncResult {
  const repo = o.repo;
  if (!isGitRepo(repo)) return blocked(o, `${repo} is not a git repository.`);

  const current = git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']).out;
  if (current !== o.branch) {
    return blocked(o, `The repository is on ${current}, not on ${o.branch}. Switch branches yourself; the tool never does.`);
  }
  const dirty = git(repo, ['status', '--porcelain', '--untracked-files=no']).out;
  if (dirty !== '') {
    const first = dirty.split('\n').slice(0, 5).join('\n');
    return blocked(o, `The repository has local changes to tracked files; refusing to update. First lines:\n${first}`);
  }

  const fetched = git(repo, ['fetch', '--prune', o.remote]);
  if (!fetched.ok) return blocked(o, `git fetch failed: ${fetched.err}`);

  const head = git(repo, ['rev-parse', 'HEAD']).out;
  const remoteRef = `${o.remote}/${o.branch}`;
  const remoteHeadResult = git(repo, ['rev-parse', '--verify', `${remoteRef}^{commit}`]);
  if (!remoteHeadResult.ok) return blocked(o, `Remote branch ${remoteRef} was not found.`);
  const remoteHead = remoteHeadResult.out;

  const state = readState(o.stateDir);
  const now = new Date().toISOString();

  if (head === remoteHead) {
    if (!o.dryRun) writeState(o.stateDir, state === null ? newState(o.branch, head, now) : { ...state, syncedAt: now });
    return { status: 'up-to-date', message: 'Already up to date.', branch: o.branch, from: head, to: head, commits: 0, dependencyFiles: [], needsInstall: false };
  }
  if (isAncestor(repo, remoteHead, head)) {
    return blocked(o, 'The local branch is ahead of the remote (local commits are not on the remote).');
  }
  if (!isAncestor(repo, head, remoteHead)) {
    return blocked(o, 'The history diverged (for example after a force-push). Resolve it by hand, for example with a fresh clone.');
  }

  const commits = Number(git(repo, ['rev-list', '--count', `${head}..${remoteHead}`]).out) || 0;
  const dependencyFiles = git(repo, ['diff', '--name-only', head, remoteHead])
    .out.split('\n')
    .filter((p) => p !== '' && isDependencyFile(p));
  const needsInstall = dependencyFiles.length > 0;

  if (o.dryRun) {
    return { status: 'would-update', message: `${commits} new commit(s) would be fast-forwarded.`, branch: o.branch, from: head, to: remoteHead, commits, dependencyFiles, needsInstall };
  }

  const merged = git(repo, ['merge', '--ff-only', remoteRef]);
  if (!merged.ok) return blocked(o, `Fast-forward failed: ${merged.err}`);

  const base = state ?? newState(o.branch, head, now);
  writeState(o.stateDir, {
    ...base,
    branch: o.branch,
    head: remoteHead,
    previousHead: head,
    syncedAt: now,
    history: [...base.history, { from: head, to: remoteHead, at: now, commits }].slice(-20),
  });
  return { status: 'updated', message: `Fast-forwarded ${commits} commit(s).`, branch: o.branch, from: head, to: remoteHead, commits, dependencyFiles, needsInstall };
}

export async function syncCli(args: string[]): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      allowPositionals: false,
      options: {
        project: { type: 'string' },
        branch: { type: 'string' },
        remote: { type: 'string' },
        state: { type: 'string' },
        'dry-run': { type: 'boolean' },
        json: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (error) {
    console.error(`qa sync: ${(error as Error).message}\n`);
    console.error(SYNC_HELP);
    return 2;
  }
  if (values.help === true) {
    console.log(SYNC_HELP);
    return 0;
  }
  if (values.project === undefined) {
    console.error('qa sync: --project is required.\n');
    console.error(SYNC_HELP);
    return 2;
  }

  const repo = resolve(values.project);
  const stateDir = resolve(values.state ?? defaultStateDir(repo));
  const result = syncRepo({
    repo,
    branch: values.branch ?? 'develop',
    remote: values.remote ?? 'origin',
    stateDir,
    dryRun: values['dry-run'] === true,
  });

  if (values.json === true) {
    console.log(JSON.stringify({ ...result, repo, stateDir }, null, 2));
  } else {
    console.log(`qa sync: ${result.status} - ${result.message}`);
    if (result.from && result.to && result.from !== result.to) {
      console.log(`Range: ${result.from.slice(0, 7)}..${result.to.slice(0, 7)}`);
    }
    if (result.needsInstall) {
      console.log(`Dependencies changed (${result.dependencyFiles.join(', ')}): reinstall them before running tests.`);
    }
    console.log(`State: ${stateDir}`);
  }
  return result.status === 'blocked' ? 3 : 0;
}
