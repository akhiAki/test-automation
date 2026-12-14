import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { executePrune, parseRunStamp, planPrune, selectBackupsToPrune, selectRunsToPrune } from '../src/commands/prune.ts';

test('parses run folder names and rejects everything else', () => {
  const date = parseRunStamp('20261212-103909');
  assert.ok(date);
  assert.equal(date.getFullYear(), 2026);
  assert.equal(date.getMonth(), 11);
  assert.equal(date.getDate(), 12);
  assert.equal(date.getHours(), 10);
  assert.equal(parseRunStamp('_state'), null);
  assert.equal(parseRunStamp('20261212_103909'), null);
  assert.equal(parseRunStamp('2026121x-103909'), null);
  assert.equal(parseRunStamp('my-custom-run'), null);
});

test('selects runs that are old and not among the newest ones', () => {
  const names = ['20261201-000000', '20261202-000000', '20261203-000000', '20261210-000000', '20261212-000000', '_state', 'custom'];
  const now = new Date(2026, 11, 12, 12, 0, 0);
  assert.deepEqual(selectRunsToPrune(names, now, 5, 2).sort(), ['20261201-000000', '20261202-000000', '20261203-000000']);
  assert.deepEqual(selectRunsToPrune(names, now, 5, 4), ['20261201-000000']);
  assert.deepEqual(selectRunsToPrune(names, now, 5, 10), []);
  assert.deepEqual(selectRunsToPrune(names, now, 365, 0), []);
});

test('selects all but the newest backups', () => {
  const names = [
    'backup-0.1.0-20261201-100000.zip',
    'backup-0.1.1-20261205-100000.zip',
    'backup-0.1.2-20261210-100000.zip',
    'history.log',
    'qa-platform-0.1.2-abc1234.zip',
  ];
  assert.deepEqual(selectBackupsToPrune(names, 2), ['backup-0.1.0-20261201-100000.zip']);
  assert.deepEqual(selectBackupsToPrune(names, 5), []);
  assert.equal(selectBackupsToPrune(names, 0).length, 3);
});

test('plans and executes a prune on a real folder tree and leaves other content alone', () => {
  const root = mkdtempSync(join(tmpdir(), 'qa-prune-'));
  try {
    for (const run of ['20250101-000000', '20250102-000000', '20261212-000000']) {
      mkdirSync(join(root, 'runs', run), { recursive: true });
      writeFileSync(join(root, 'runs', run, 'results.json'), '{}');
    }
    mkdirSync(join(root, 'runs', '_state', 'demo'), { recursive: true });
    writeFileSync(join(root, 'runs', '_state', 'demo', 'git-state.json'), '{}');
    mkdirSync(join(root, 'releases'), { recursive: true });
    for (const name of ['backup-0.1.0-20250101-000000.zip', 'backup-0.1.1-20250601-000000.zip', 'history.log']) {
      writeFileSync(join(root, 'releases', name), 'zip');
    }

    const items = planPrune({ root, keepDays: 30, keepLast: 1, keepBackups: 1, now: new Date(2026, 11, 13) });
    assert.deepEqual(items.map((i) => i.name).sort(), ['20250101-000000', '20250102-000000', 'backup-0.1.0-20250101-000000.zip']);
    assert.ok(existsSync(join(root, 'runs', '20250101-000000')), 'planning must not delete anything');

    const result = executePrune(items);
    assert.equal(result.failed.length, 0);
    assert.ok(!existsSync(join(root, 'runs', '20250101-000000')));
    assert.ok(!existsSync(join(root, 'releases', 'backup-0.1.0-20250101-000000.zip')));
    assert.ok(existsSync(join(root, 'runs', '20261212-000000')));
    assert.ok(existsSync(join(root, 'runs', '_state', 'demo', 'git-state.json')));
    assert.ok(existsSync(join(root, 'releases', 'backup-0.1.1-20250601-000000.zip')));
    assert.ok(existsSync(join(root, 'releases', 'history.log')));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
