import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { quote, runCommand } from '../src/lib/proc.ts';

function node(code: string): string {
  return `${quote(process.execPath)} -e ${quote(code)}`;
}

test('quote leaves safe arguments alone and wraps the others', () => {
  assert.equal(quote('--reporter=list,json'), '--reporter=list,json');
  assert.equal(quote('not external'), '"not external"');
  assert.equal(quote('a | b & c'), '"a | b & c"');
});

test('runs a command, keeps its output in the log and reports the exit code', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-proc-'));
  try {
    const logFile = join(dir, 'out.log');
    const result = await runCommand({ command: node('console.log("hello"); process.exit(3)'), cwd: dir, logFile, timeoutMs: 20000 });
    assert.equal(result.exitCode, 3);
    assert.equal(result.timedOut, false);
    assert.match(readFileSync(logFile, 'utf8'), /hello/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('stops a command that runs past the timeout', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-proc-'));
  try {
    const started = Date.now();
    const result = await runCommand({ command: node('setTimeout(() => {}, 30000)'), cwd: dir, logFile: join(dir, 'out.log'), timeoutMs: 500 });
    assert.equal(result.timedOut, true);
    assert.ok(Date.now() - started < 15000, 'the whole process tree must be stopped, not just the shell');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('passes extra environment variables to the command', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-proc-'));
  try {
    const logFile = join(dir, 'out.log');
    await runCommand({ command: node('console.log(process.env.QA_TEST_VALUE)'), cwd: dir, env: { QA_TEST_VALUE: 'visible' }, logFile, timeoutMs: 20000 });
    assert.match(readFileSync(logFile, 'utf8'), /visible/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
