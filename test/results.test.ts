import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseResults, stripAnsi } from '../src/lib/results.ts';
import { mixedReport } from './fixtures.ts';

const ESC = String.fromCharCode(27);

test('counts every status and reads run-level stats', () => {
  const run = parseResults(mixedReport);
  assert.deepEqual(run.counts, { total: 4, passed: 1, failed: 1, flaky: 1, skipped: 1 });
  assert.equal(run.durationMs, 35000);
  assert.equal(run.startedAt, '2026-12-08T09:00:00.000Z');
});

test('builds titles from nested describes and omits the file-level suite', () => {
  const titles = parseResults(mixedReport).tests.map((t) => t.title);
  assert.deepEqual(titles, [
    'user can place an order',
    'Cart › removes an item',
    'Cart › updates the badge',
    'shows the empty state',
  ]);
});

test('reads details of a failed test', () => {
  const failed = parseResults(mixedReport).tests.find((t) => t.status === 'unexpected');
  assert.ok(failed);
  assert.equal(failed.file, 'checkout.spec.ts');
  assert.equal(failed.line, 12);
  assert.equal(failed.project, 'chromium');
  assert.equal(failed.durationMs, 30500);
  assert.ok(failed.error?.startsWith('Error: locator.click'));
});

test('keeps only attachments that have a file path', () => {
  const failed = parseResults(mixedReport).tests.find((t) => t.status === 'unexpected');
  assert.equal(failed?.attachments.length, 1);
  assert.equal(failed?.attachments[0]?.name, 'trace');
});

test('flaky tests keep the error of the failed attempt', () => {
  const flaky = parseResults(mixedReport).tests.find((t) => t.status === 'flaky');
  assert.ok(flaky);
  assert.equal(flaky.attempts, 2);
  assert.equal(flaky.durationMs, 1700);
  assert.ok(flaky.error?.includes('toHaveText'));
});

test('passed and skipped tests carry no error', () => {
  const others = parseResults(mixedReport).tests.filter(
    (t) => t.status === 'expected' || t.status === 'skipped',
  );
  assert.ok(others.every((t) => t.error === null));
});

test('reports run-level errors', () => {
  assert.deepEqual(parseResults(mixedReport).globalErrors, ['Error: global setup failed']);
});

test('removes terminal color codes from error messages', () => {
  const run = parseResults({
    suites: [
      {
        title: 'a.spec.ts',
        specs: [
          {
            title: 't',
            tests: [
              {
                status: 'unexpected',
                results: [{ error: { message: `${ESC}[31mError:${ESC}[39m boom` } }],
              },
            ],
          },
        ],
      },
    ],
  });
  assert.equal(run.tests[0]?.error, 'Error: boom');
  assert.equal(stripAnsi(`${ESC}[1;31mred${ESC}[0m`), 'red');
});

test('truncates very long errors', () => {
  const run = parseResults({
    suites: [
      {
        title: 'a.spec.ts',
        specs: [
          {
            title: 't',
            tests: [{ status: 'unexpected', results: [{ error: { message: 'x'.repeat(5000) } }] }],
          },
        ],
      },
    ],
  });
  const error = run.tests[0]?.error ?? '';
  assert.ok(error.endsWith('(truncated)'));
  assert.ok(error.length < 2100);
});

test('handles empty or unexpected input without throwing', () => {
  assert.equal(parseResults({}).counts.total, 0);
  assert.equal(parseResults(null).counts.total, 0);
  assert.equal(parseResults({ suites: [{}] }).counts.total, 0);
});
