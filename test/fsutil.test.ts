import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dirSize, formatBytes } from '../src/lib/fsutil.ts';
import { resolveProjectDir } from '../src/lib/projects.ts';

test('formats byte counts', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.0 MB');
});

test('sums file sizes recursively and tolerates a missing folder', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-fs-'));
  try {
    mkdirSync(join(dir, 'a', 'b'), { recursive: true });
    writeFileSync(join(dir, 'one.txt'), '1234567890');
    writeFileSync(join(dir, 'a', 'b', 'two.txt'), '12345');
    assert.deepEqual(dirSize(dir), { bytes: 15, files: 2 });
    assert.deepEqual(dirSize(join(dir, 'missing')), { bytes: 0, files: 0 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('does not follow symbolic links', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-fs-'));
  try {
    const outside = join(dir, 'outside');
    const inside = join(dir, 'inside');
    mkdirSync(outside);
    mkdirSync(inside);
    writeFileSync(join(outside, 'big.txt'), 'x'.repeat(1000));
    writeFileSync(join(inside, 'small.txt'), 'abc');
    try {
      symlinkSync(outside, join(inside, 'link'), 'dir');
    } catch {
      return; // creating links may need privileges on some systems; nothing to check then
    }
    assert.deepEqual(dirSize(inside), { bytes: 3, files: 1 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('resolves a project by name or by path', () => {
  assert.equal(resolveProjectDir('shop', join('root', 'projects')), join('root', 'projects', 'shop'));
  assert.equal(resolveProjectDir(join('some', 'where'), join('root', 'projects')), join(process.cwd(), 'some', 'where'));
});
