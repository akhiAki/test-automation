import { test } from 'node:test';
import assert from 'node:assert/strict';
import { delimiter, join } from 'node:path';
import { buildPytestArgs, buildPytestEnv, exitCodeFor, parseXdist } from '../src/lib/pytest-args.ts';

const outDir = join('runs', 'x');

test('parses the xdist option', () => {
  assert.equal(parseXdist('auto'), 'auto');
  assert.equal(parseXdist('off'), 'off');
  assert.equal(parseXdist('4'), '4');
  assert.equal(parseXdist('0'), null);
  assert.equal(parseXdist('abc'), null);
  assert.equal(parseXdist('-2'), null);
});

test('builds the default pytest arguments', () => {
  const args = buildPytestArgs({ outDir, xdist: 'auto', coverage: false, allure: false, extra: [] });
  assert.deepEqual(args, ['-m', 'pytest', '-p', 'qa_results', '-p', 'no:cacheprovider', '--color=no', '-n', 'auto']);
});

test('adds markers, coverage, allure and extra arguments in order', () => {
  const args = buildPytestArgs({ outDir, markers: 'not external', xdist: '2', coverage: true, allure: true, extra: ['-k', 'orders'] });
  assert.deepEqual(args, [
    '-m',
    'pytest',
    '-p',
    'qa_results',
    '-p',
    'no:cacheprovider',
    '--color=no',
    '-m',
    'not external',
    '-n',
    '2',
    '--cov',
    '--cov-report=term',
    `--cov-report=xml:${join(outDir, 'coverage.xml')}`,
    `--alluredir=${join(outDir, 'allure-results')}`,
    '-k',
    'orders',
  ]);
});

test('xdist can be switched off', () => {
  const args = buildPytestArgs({ outDir, xdist: 'off', coverage: false, allure: false, extra: [] });
  assert.ok(!args.includes('-n'));
});

test('builds the environment from variable names without exposing values', () => {
  const { env, missing } = buildPytestEnv({
    resultsFile: join(outDir, 'results.json'),
    coverageFile: join(outDir, '.coverage'),
    toolPythonDir: 'tool-python',
    existingPythonPath: 'other',
    settings: 'config.settings_test',
    dbUrlEnv: 'MY_DB',
    baseUrlEnv: 'MY_URL',
    allowWrites: true,
    dbAllowHosts: 'localhost',
    dbDenyHosts: 'prod-db',
    source: { MY_DB: 'sqlite:///:memory:' },
  });
  assert.equal(env.PYTHONPATH, `tool-python${delimiter}other`);
  assert.equal(env.DATABASE_URL, 'sqlite:///:memory:');
  assert.equal(env.QA_EXTERNAL_BASE_URL, undefined);
  assert.deepEqual(missing, ['MY_URL']);
  assert.equal(env.DJANGO_SETTINGS_MODULE, 'config.settings_test');
  assert.equal(env.QA_ALLOW_WRITES, '1');
  assert.equal(env.QA_DB_ALLOW_HOSTS, 'localhost');
  assert.equal(env.QA_DB_DENY_HOSTS, 'prod-db');
  assert.equal(env.QA_RESULTS_FILE, join(outDir, 'results.json'));
});

test('writes stay disabled unless allowed', () => {
  const { env } = buildPytestEnv({ resultsFile: 'r', coverageFile: 'c', toolPythonDir: 't', allowWrites: false, source: {} });
  assert.equal(env.QA_ALLOW_WRITES, undefined);
  assert.equal(env.PYTHONPATH, 't');
});

test('maps pytest exit codes to the tool exit codes', () => {
  assert.equal(exitCodeFor(0, false, true), 0);
  assert.equal(exitCodeFor(1, false, true), 1);
  assert.equal(exitCodeFor(5, false, true), 3);
  assert.equal(exitCodeFor(3, false, true), 3);
  assert.equal(exitCodeFor(0, true, true), 3);
  assert.equal(exitCodeFor(null, false, true), 3);
  assert.equal(exitCodeFor(0, false, false), 3);
});
