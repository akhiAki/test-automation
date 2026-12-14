import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { executeClean, planClean } from '../src/commands/clean.ts';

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

function put(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text, 'utf8');
}

/** projects/demo with a repo, a venv, node_modules, state, one clean and one dirty work tree. */
function withProject(fn: (project: string) => void): void {
  const base = mkdtempSync(join(tmpdir(), 'qa-clean-'));
  try {
    const project = join(base, 'projects', 'demo');
    const repo = join(project, 'repo');
    mkdirSync(repo, { recursive: true });
    sh(repo, 'init', '--initial-branch=develop');
    put(join(repo, 'README.md'), 'hello\n');
    sh(repo, 'add', '-A');
    sh(repo, 'commit', '-m', 'initial');

    put(join(project, '.venv', 'pyvenv.cfg'), 'home = /usr/bin\n');
    put(join(project, 'state', 'git-state.json'), '{}');
    put(join(repo, 'node_modules', 'pkg', 'index.js'), 'x');
    put(join(repo, 'frontend', 'node_modules', 'pkg', 'index.js'), 'x');

    sh(repo, 'worktree', 'add', '-b', 'ai/qa-clean', join(project, 'work', 'ai', 'qa-clean'));
    sh(repo, 'worktree', 'add', '-b', 'ai/qa-dirty', join(project, 'work', 'ai', 'qa-dirty'));
    put(join(project, 'work', 'ai', 'qa-dirty', 'README.md'), 'edited\n');
    fn(project);
  } finally {
    try {
      rmSync(base, { recursive: true, force: true });
    } catch {
      // read-only git objects can resist deletion on Windows
    }
  }
}

test('plans removal of rebuildable items and skips risky ones', () =>
  withProject((project) => {
    const plan = planClean(project, ['venv', 'node-modules', 'work'], false);
    const byTarget = (target: string) => plan.items.filter((i) => i.target === target);
    assert.equal(byTarget('venv').length, 1);
    assert.equal(byTarget('venv')[0]?.action, 'remove');
    assert.equal(byTarget('node-modules').length, 2);
    assert.ok(byTarget('node-modules').every((i) => i.action === 'remove'));
    const work = byTarget('work');
    assert.equal(work.length, 2);
    assert.equal(work.find((i) => i.path.endsWith('qa-clean'))?.action, 'remove');
    const dirty = work.find((i) => i.path.endsWith('qa-dirty'));
    assert.equal(dirty?.action, 'skip');
    assert.match(dirty?.reason ?? '', /uncommitted/);
    assert.ok(existsSync(join(project, '.venv')), 'planning must not delete anything');
  }));

test('a folder named .venv without pyvenv.cfg is never removed', () =>
  withProject((project) => {
    rmSync(join(project, '.venv', 'pyvenv.cfg'));
    put(join(project, '.venv', 'something.txt'), 'x');
    const plan = planClean(project, ['venv'], false);
    assert.equal(plan.items[0]?.action, 'skip');
    executeClean(plan, false);
    assert.ok(existsSync(join(project, '.venv', 'something.txt')));
  }));

test('executes the plan, keeps state, commits and dirty work trees', () =>
  withProject((project) => {
    const plan = planClean(project, ['venv', 'node-modules', 'work'], false);
    const result = executeClean(plan, false);
    assert.equal(result.failed.length, 0);

    assert.ok(!existsSync(join(project, '.venv')));
    assert.ok(!existsSync(join(project, 'repo', 'node_modules')));
    assert.ok(!existsSync(join(project, 'repo', 'frontend', 'node_modules')));
    assert.ok(!existsSync(join(project, 'work', 'ai', 'qa-clean')));
    assert.ok(existsSync(join(project, 'work', 'ai', 'qa-dirty', 'README.md')), 'dirty work tree must survive');
    assert.ok(existsSync(join(project, 'state', 'git-state.json')));
    assert.ok(existsSync(join(project, 'repo', 'README.md')));
    assert.match(sh(join(project, 'repo'), 'branch', '--list', 'ai/qa-clean'), /ai\/qa-clean/, 'the branch stays in the repository');
  }));

test('--force removes a dirty work tree too', () =>
  withProject((project) => {
    const plan = planClean(project, ['work'], true);
    assert.ok(plan.items.every((i) => i.action === 'remove'));
    const result = executeClean(plan, true);
    assert.equal(result.failed.length, 0);
    assert.ok(!existsSync(join(project, 'work', 'ai', 'qa-dirty')));
  }));
