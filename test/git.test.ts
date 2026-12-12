import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { syncRepo } from '../src/commands/sync.ts';
import { analyzeChanges } from '../src/commands/changes.ts';
import { readState } from '../src/lib/state.ts';

const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'QA',
  GIT_AUTHOR_EMAIL: 'qa@example.test',
  GIT_COMMITTER_NAME: 'QA',
  GIT_COMMITTER_EMAIL: 'qa@example.test',
};

function sh(cwd: string, ...args: string[]): string {
  const r = spawnSync('git', args, { cwd, env: ENV, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout.trim();
}

function put(root: string, file: string, text: string): void {
  const full = join(root, file);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text, 'utf8');
}

interface Fixture {
  base: string;
  upstream: string;
  repo: string;
  stateDir: string;
}

/** A bare remote, an upstream clone that plays "the team", and the project clone used by the tool. */
function withFixture(fn: (f: Fixture) => void): void {
  const base = mkdtempSync(join(tmpdir(), 'qa-git-'));
  try {
    const remote = join(base, 'remote.git');
    const upstream = join(base, 'upstream');
    const repo = join(base, 'projects', 'demo', 'repo');
    sh(base, 'init', '--bare', '--initial-branch=develop', remote);
    sh(base, 'init', '--initial-branch=develop', upstream);
    sh(upstream, 'remote', 'add', 'origin', remote);
    put(upstream, 'README.md', 'hello\n');
    sh(upstream, 'add', '-A');
    sh(upstream, 'commit', '-m', 'initial');
    sh(upstream, 'push', '-u', 'origin', 'develop');
    sh(base, 'clone', '--branch', 'develop', remote, repo);
    fn({ base, upstream, repo, stateDir: join(base, 'projects', 'demo', 'state') });
  } finally {
    try {
      rmSync(base, { recursive: true, force: true });
    } catch {
      // read-only git objects can resist deletion on Windows; the temp folder is harmless
    }
  }
}

function commitUpstream(f: Fixture, message: string, files: Record<string, string>): void {
  for (const [file, text] of Object.entries(files)) put(f.upstream, file, text);
  sh(f.upstream, 'add', '-A');
  sh(f.upstream, 'commit', '-m', message);
  sh(f.upstream, 'push');
}

function options(f: Fixture, dryRun = false) {
  return { repo: f.repo, branch: 'develop', remote: 'origin', stateDir: f.stateDir, dryRun };
}

test('first sync records a baseline and reports up to date', () =>
  withFixture((f) => {
    const result = syncRepo(options(f));
    assert.equal(result.status, 'up-to-date');
    const state = readState(f.stateDir);
    assert.ok(state);
    assert.equal(state.reviewed, state.head);
    assert.equal(state.previousHead, null);
  }));

test('sync fast-forwards new commits and flags dependency changes', () =>
  withFixture((f) => {
    syncRepo(options(f));
    commitUpstream(f, 'add cart', { 'package.json': '{}\n', 'src/Cart.ts': 'export const a = 1;\n' });

    const result = syncRepo(options(f));
    assert.equal(result.status, 'updated');
    assert.equal(result.commits, 1);
    assert.deepEqual(result.dependencyFiles, ['package.json']);
    assert.equal(result.needsInstall, true);

    const state = readState(f.stateDir);
    assert.equal(state?.head, sh(f.repo, 'rev-parse', 'HEAD'));
    assert.notEqual(state?.reviewed, state?.head);
  }));

test('dry run reports the update without changing anything', () =>
  withFixture((f) => {
    syncRepo(options(f));
    const before = sh(f.repo, 'rev-parse', 'HEAD');
    commitUpstream(f, 'more', { 'a.txt': 'a\n' });

    const result = syncRepo(options(f, true));
    assert.equal(result.status, 'would-update');
    assert.equal(sh(f.repo, 'rev-parse', 'HEAD'), before);
  }));

test('sync refuses to run with local changes to tracked files', () =>
  withFixture((f) => {
    put(f.repo, 'README.md', 'edited locally\n');
    const result = syncRepo(options(f));
    assert.equal(result.status, 'blocked');
    assert.match(result.message, /local changes/);
  }));

test('sync refuses to run on another branch', () =>
  withFixture((f) => {
    sh(f.repo, 'checkout', '-b', 'feature');
    const result = syncRepo(options(f));
    assert.equal(result.status, 'blocked');
    assert.match(result.message, /feature/);
  }));

test('sync refuses when local commits are not on the remote', () =>
  withFixture((f) => {
    put(f.repo, 'local.txt', 'x\n');
    sh(f.repo, 'add', '-A');
    sh(f.repo, 'commit', '-m', 'local only');
    const result = syncRepo(options(f));
    assert.equal(result.status, 'blocked');
    assert.match(result.message, /ahead/);
  }));

test('sync refuses when history diverged', () =>
  withFixture((f) => {
    put(f.repo, 'local.txt', 'x\n');
    sh(f.repo, 'add', '-A');
    sh(f.repo, 'commit', '-m', 'local only');
    commitUpstream(f, 'upstream change', { 'up.txt': 'y\n' });
    const result = syncRepo(options(f));
    assert.equal(result.status, 'blocked');
    assert.match(result.message, /diverged/);
  }));

test('changes lists files since the baseline and finds missing tests', () =>
  withFixture((f) => {
    syncRepo(options(f));
    commitUpstream(f, 'add features', {
      'src/Cart.ts': 'export const cart = 1;\n',
      'src/Order.ts': 'export const order = 1;\n',
      'e2e/order.spec.ts': 'export {};\n',
    });
    syncRepo(options(f));

    const outcome = analyzeChanges({
      repo: f.repo,
      to: 'HEAD',
      stateDir: f.stateDir,
      outDir: join(f.base, 'out'),
      mark: false,
      patch: true,
      maxPatchBytes: 100000,
    });
    assert.ok(outcome.ok);
    const { report } = outcome;
    assert.equal(report.commits.length, 1);
    assert.equal(report.counts.source, 2);
    assert.equal(report.counts.test, 1);
    assert.deepEqual(report.gaps.newWithoutTests, ['src/Cart.ts']);
    assert.ok(existsSync(join(f.base, 'out', 'changes.md')));
    assert.ok(existsSync(join(f.base, 'out', 'changes.json')));
    assert.ok(existsSync(join(f.base, 'out', 'changes.patch')));

    const marked = analyzeChanges({ repo: f.repo, to: 'HEAD', stateDir: f.stateDir, outDir: join(f.base, 'out2'), mark: true, patch: false, maxPatchBytes: 1000 });
    assert.ok(marked.ok);
    const state = readState(f.stateDir);
    assert.equal(state?.reviewed, state?.head);
  }));

test('changes explains how to get a baseline when none exists', () =>
  withFixture((f) => {
    const outcome = analyzeChanges({ repo: f.repo, to: 'HEAD', stateDir: f.stateDir, mark: false, patch: false, maxPatchBytes: 1000 });
    assert.equal(outcome.ok, false);
  }));
