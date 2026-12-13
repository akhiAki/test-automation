import { delimiter, join } from 'node:path';

export interface PytestPlan {
  outDir: string;
  markers?: string;
  /** 'auto', a number as text, or 'off' */
  xdist: string;
  coverage: boolean;
  allure: boolean;
  extra: string[];
}

/** Valid values: auto, off, or a positive integer. Returns null for anything else. */
export function parseXdist(value: string): string | null {
  if (value === 'auto' || value === 'off') return value;
  return /^[1-9][0-9]*$/.test(value) ? value : null;
}

/** Arguments after the python executable. The first -m belongs to python, the second to pytest. */
export function buildPytestArgs(p: PytestPlan): string[] {
  const args = ['-m', 'pytest', '-p', 'qa_results', '-p', 'no:cacheprovider', '--color=no'];
  if (p.markers !== undefined && p.markers !== '') args.push('-m', p.markers);
  if (p.xdist !== 'off') args.push('-n', p.xdist);
  if (p.coverage) args.push('--cov', '--cov-report=term', `--cov-report=xml:${join(p.outDir, 'coverage.xml')}`);
  if (p.allure) args.push(`--alluredir=${join(p.outDir, 'allure-results')}`);
  args.push(...p.extra);
  return args;
}

export interface EnvPlan {
  resultsFile: string;
  coverageFile: string;
  toolPythonDir: string;
  existingPythonPath?: string;
  settings?: string;
  dbUrlEnv?: string;
  baseUrlEnv?: string;
  allowWrites: boolean;
  dbAllowHosts?: string;
  dbDenyHosts?: string;
  /** Where *_env names are looked up (process environment plus loaded env files). */
  source: Record<string, string | undefined>;
}

/**
 * Variables added for the pytest process. Values come from `source`; only variable NAMES are
 * ever reported back (in `missing`), never values.
 */
export function buildPytestEnv(p: EnvPlan): { env: Record<string, string>; missing: string[] } {
  const env: Record<string, string> = {
    PYTHONPATH: p.existingPythonPath ? `${p.toolPythonDir}${delimiter}${p.existingPythonPath}` : p.toolPythonDir,
    QA_RESULTS_FILE: p.resultsFile,
    COVERAGE_FILE: p.coverageFile,
    PYTHONUTF8: '1',
    PYTHONDONTWRITEBYTECODE: '1',
  };
  const missing: string[] = [];
  const fromName = (name: string | undefined, target: string): void => {
    if (name === undefined || name === '') return;
    const value = p.source[name];
    if (value === undefined || value === '') missing.push(name);
    else env[target] = value;
  };
  fromName(p.dbUrlEnv, 'DATABASE_URL');
  fromName(p.baseUrlEnv, 'QA_EXTERNAL_BASE_URL');
  if (p.settings) env.DJANGO_SETTINGS_MODULE = p.settings;
  if (p.allowWrites) env.QA_ALLOW_WRITES = '1';
  if (p.dbAllowHosts) env.QA_DB_ALLOW_HOSTS = p.dbAllowHosts;
  if (p.dbDenyHosts) env.QA_DB_DENY_HOSTS = p.dbDenyHosts;
  return { env, missing };
}

/** Exit code of `qa pytest`: 0 passed, 1 test failures, 3 infrastructure problem. */
export function exitCodeFor(pytestExit: number | null, timedOut: boolean, hasResults: boolean): number {
  if (timedOut || pytestExit === null || !hasResults) return 3;
  if (pytestExit === 0) return 0;
  if (pytestExit === 1) return 1;
  return 3;
}
