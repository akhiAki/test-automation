import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isQaResults, parseQaResults } from '../src/lib/qa-results.ts';

const sample = {
  schema: 1,
  runner: 'pytest',
  startedAt: '2026-12-12T10:00:00+00:00',
  durationMs: 5000,
  exitStatus: 1,
  tests: [
    { nodeid: 'tests/api/test_orders.py::TestOrders::test_list', file: 'tests/api/test_orders.py', line: 12, status: 'passed', durationMs: 120.5, error: null },
    { nodeid: 'tests/api/test_orders.py::test_create', file: 'tests/api/test_orders.py', line: 30, status: 'failed', durationMs: 80, error: 'assert 1 == 2' },
    { nodeid: 'tests/unit/test_x.py::test_skip', file: 'tests/unit/test_x.py', line: 5, status: 'skipped', durationMs: 0, error: null },
    { nodeid: 'tests/unit/test_x.py::test_known', file: 'tests/unit/test_x.py', line: 9, status: 'xfailed', durationMs: 2, error: null },
  ],
  errors: ['tests/broken.py: ImportError'],
};

test('recognizes the normalized results format', () => {
  assert.equal(isQaResults(sample), true);
  assert.equal(isQaResults({ suites: [] }), false);
  assert.equal(isQaResults(null), false);
  assert.equal(isQaResults({ schema: 2, runner: 'pytest' }), false);
});

test('maps pytest outcomes to the common statuses and counts them', () => {
  const run = parseQaResults(sample);
  assert.deepEqual(run.counts, { total: 4, passed: 2, failed: 1, flaky: 0, skipped: 1 });
  assert.equal(run.durationMs, 5000);
  assert.equal(run.startedAt, '2026-12-12T10:00:00+00:00');
  assert.deepEqual(run.globalErrors, ['tests/broken.py: ImportError']);
});

test('builds readable titles from node ids', () => {
  const titles = parseQaResults(sample).tests.map((t) => t.title);
  assert.deepEqual(titles, ['TestOrders \u203a test_list', 'test_create', 'test_skip', 'test_known']);
});

test('keeps location and error of failed tests only', () => {
  const tests = parseQaResults(sample).tests;
  const failed = tests.find((t) => t.status === 'unexpected');
  assert.equal(failed?.error, 'assert 1 == 2');
  assert.equal(failed?.file, 'tests/api/test_orders.py');
  assert.equal(failed?.line, 30);
  assert.equal(failed?.project, 'pytest');
  assert.ok(tests.filter((t) => t.status !== 'unexpected').every((t) => t.error === null));
});

test('handles an empty results file', () => {
  const run = parseQaResults({ schema: 1, runner: 'pytest' });
  assert.equal(run.counts.total, 0);
  assert.equal(run.durationMs, 0);
});
