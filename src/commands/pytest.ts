import { parseArgs, parseEnv } from 'node:util';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { basename, dirname, join, resolve } from 'node:path';
import { quote, runCommand } from '../lib/proc.ts';
import { buildPytestArgs, buildPytestEnv, exitCodeFor, parseXdist } from '../lib/pytest-args.ts';
import { TOOL_ROOT, gitInfo, stamp } from '../lib/runinfo.ts';

export const PYTEST_HELP = `qa pytest - run a Django/pytest backend suite and save normalized results

Usage: qa pytest --project <path-to-repository> [options] [-- <extra pytest args>]

Project and environment:
  --project <path>         The git repository of the backend project                [required]
  --cwd <folder>           Folder inside the repository where pytest runs (default: .)
  --venv <dir>             Virtual environment (default: projects/<name>/.venv when the folder
                           is named repo, otherwise runs/_venv/<folder name>)
  --python <exe>           Interpreter used to create the venv (default: python)
  --requirements <file>    Project requirements, relative to the repository (repeatable)
  --qa-requirements <file> QA packages (default: templates/backend-starter/requirements-qa.txt)
  --install                Reinstall packages even if nothing changed
  --no-install             Never install packages
  --env-file <file>        Load KEY=VALUE pairs for the tests (repeatable; use the project's .env only)

Test selection and output:
  --markers <expr>         pytest marker expression (for example: not external)
  --xdist <auto|N|off>     Parallel workers (default: auto)
  --coverage               Measure coverage (coverage.xml in the run folder)
  --no-allure              Do not write Allure results
  --out <dir>              Run folder (default: <repo>/runs/<timestamp>)
  --timeout-min <n>        Stop the run after n minutes (default: 30)
  --dry-run                Print the plan and exit; nothing is created or executed

Values passed to the tests (names of variables, never the values, are shown):
  --settings <module>      DJANGO_SETTINGS_MODULE
  --db-url-env <NAME>      DATABASE_URL is taken from the variable NAME
  --base-url-env <NAME>    QA_EXTERNAL_BASE_URL is taken from the variable NAME
  --allow-writes           QA_ALLOW_WRITES=1 (external tests may change data)
  --db-allow-hosts <list>  QA_DB_ALLOW_HOSTS (comma-separated)
  --db-deny-hosts <list>   QA_DB_DENY_HOSTS (comma-separated)

Exit codes: 0 all passed, 1 test failures, 2 usage error, 3 infrastructure problem
(timeout, install failure, database guard, nothing collected, no results file).
Build the readable report afterwards with: qa report --run <run folder>
`;

function defaultVenvDir(repo: string): string {
  if (basename(repo) === 'repo') return join(dirname(repo), '.venv');
  return join(TOOL_ROOT, 'runs', '_venv', basename(repo));
}

function venvPython(venv: string): string {
  return process.platform === 'win32' ? join(venv, 'Scripts', 'python.exe') : join(venv, 'bin', 'python');
}

function hashOf(files: string[]): string {
  const hash = createHash('sha256');
  for (const file of files) hash.update(readFileSync(file));
  return hash.digest('hex');
}

function readMarker(venv: string): string | null {
  const file = join(venv, '.qa-installed.json');
  if (!existsSync(file)) return null;
  try {
    return (JSON.parse(readFileSync(file, 'utf8')) as { hash?: string }).hash ?? null;
  } catch {
    return null;
  }
}

export async function pytestCli(args: string[]): Promise<number> {
  const dd = args.indexOf('--');
  const own = dd === -1 ? args : args.slice(0, dd);
  const extra = dd === -1 ? [] : args.slice(dd + 1);

  let values;
  try {
    ({ values } = parseArgs({
      args: own,
      allowPositionals: false,
      options: {
        project: { type: 'string' },
        cwd: { type: 'string' },
        venv: { type: 'string' },
        python: { type: 'string' },
        requirements: { type: 'string', multiple: true },
        'qa-requirements': { type: 'string' },
        install: { type: 'boolean' },
        'no-install': { type: 'boolean' },
        'env-file': { type: 'string', multiple: true },
        markers: { type: 'string' },
        xdist: { type: 'string' },
        coverage: { type: 'boolean' },
        'no-allure': { type: 'boolean' },
        out: { type: 'string' },
        'timeout-min': { type: 'string' },
        'dry-run': { type: 'boolean' },
        settings: { type: 'string' },
        'db-url-env': { type: 'string' },
        'base-url-env': { type: 'string' },
        'allow-writes': { type: 'boolean' },
        'db-allow-hosts': { type: 'string' },
        'db-deny-hosts': { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (error) {
    console.error(`qa pytest: ${(error as Error).message}\n`);
    console.error(PYTEST_HELP);
    return 2;
  }

  if (values.help === true) {
    console.log(PYTEST_HELP);
    return 0;
  }
  if (values.project === undefined) {
    console.error('qa pytest: --project is required.\n');
    console.error(PYTEST_HELP);
    return 2;
  }

  const repo = resolve(values.project);
  const cwd = resolve(repo, values.cwd ?? '.');
  if (!existsSync(cwd)) {
    console.error(`qa pytest: folder not found: ${cwd}`);
    return 2;
  }
  const xdist = parseXdist(values.xdist ?? 'auto');
  if (xdist === null) {
    console.error('qa pytest: --xdist must be auto, off or a positive number.');
    return 2;
  }
  const timeoutMin = Number(values['timeout-min'] ?? '30');
  if (!Number.isFinite(timeoutMin) || timeoutMin <= 0) {
    console.error('qa pytest: --timeout-min must be a positive number.');
    return 2;
  }

  const qaRequirements = resolve(values['qa-requirements'] ?? join(TOOL_ROOT, 'templates', 'backend-starter', 'requirements-qa.txt'));
  const projectRequirements = (values.requirements ?? []).map((r) => resolve(repo, r));
  const envFiles = (values['env-file'] ?? []).map((f) => resolve(f));
  for (const file of [qaRequirements, ...projectRequirements, ...envFiles]) {
    if (!existsSync(file)) {
      console.error(`qa pytest: file not found: ${file}`);
      return 2;
    }
  }

  const fileVars: Record<string, string> = {};
  for (const file of envFiles) Object.assign(fileVars, parseEnv(readFileSync(file, 'utf8')));

  const venv = resolve(values.venv ?? defaultVenvDir(repo));
  const python = venvPython(venv);
  const outDir = resolve(values.out ?? join(TOOL_ROOT, 'runs', stamp()));
  const resultsFile = join(outDir, 'results.json');

  const { env: overlay, missing } = buildPytestEnv({
    resultsFile,
    coverageFile: join(outDir, '.coverage'),
    toolPythonDir: join(TOOL_ROOT, 'python'),
    existingPythonPath: process.env.PYTHONPATH,
    settings: values.settings,
    dbUrlEnv: values['db-url-env'],
    baseUrlEnv: values['base-url-env'],
    allowWrites: values['allow-writes'] === true,
    dbAllowHosts: values['db-allow-hosts'],
    dbDenyHosts: values['db-deny-hosts'],
    source: { ...process.env, ...fileVars },
  });
  const childEnv = { ...fileVars, ...overlay };

  const pytestArgs = buildPytestArgs({
    outDir,
    markers: values.markers,
    xdist,
    coverage: values.coverage === true,
    allure: values['no-allure'] !== true,
    extra,
  });
  const command = [quote(python), ...pytestArgs.map(quote)].join(' ');

  const requirementFiles = [...projectRequirements, qaRequirements];
  const wantedHash = hashOf(requirementFiles);
  const installNeeded = values['no-install'] !== true && (values.install === true || readMarker(venv) !== wantedHash);
  const venvMissing = !existsSync(python);

  console.log(`Project:   ${repo}`);
  console.log(`Tests in:  ${cwd}`);
  console.log(`Venv:      ${venv}${venvMissing ? ' (will be created)' : ''}`);
  console.log(`Run dir:   ${outDir}`);
  if (installNeeded) for (const f of requirementFiles) console.log(`Install:   pip install -r ${f}`);
  else console.log('Install:   not needed');
  console.log(`Command:   ${command}`);
  console.log(`Variables: ${Object.keys(childEnv).sort().join(', ')}`);
  if (missing.length > 0) console.log(`Warning:   variables not set (names only): ${missing.join(', ')}`);

  if (values['dry-run'] === true) {
    console.log('\nDry run: nothing was created or executed.');
    return 0;
  }

  mkdirSync(outDir, { recursive: true });
  const startedAt = new Date();
  const pythonVersion = (): string => {
    const r = spawnSync(python, ['--version'], { encoding: 'utf8' });
    return `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
  };

  if (venvMissing) {
    console.log('\nCreating the virtual environment...');
    const created = spawnSync(values.python ?? 'python', ['-m', 'venv', venv], { stdio: 'inherit' });
    if (created.status !== 0) {
      console.error('qa pytest: could not create the virtual environment.');
      return 3;
    }
  }
  if (installNeeded) {
    let step = 0;
    for (const file of requirementFiles) {
      step += 1;
      console.log(`\nInstalling ${file}`);
      const installed = await runCommand({
        command: `${quote(python)} -m pip install -r ${quote(file)}`,
        cwd: repo,
        logFile: join(outDir, `setup-${step}.log`),
        timeoutMs: 30 * 60_000,
      });
      if (installed.exitCode !== 0) {
        console.error(`qa pytest: pip install failed (see setup-${step}.log in the run folder).`);
        return 3;
      }
    }
    writeFileSync(join(venv, '.qa-installed.json'), `${JSON.stringify({ hash: wantedHash })}\n`, 'utf8');
  }

  const result = await runCommand({
    command,
    cwd,
    env: childEnv,
    logFile: join(outDir, 'pytest.log'),
    timeoutMs: timeoutMin * 60_000,
  });

  const hasResults = existsSync(resultsFile);
  const code = exitCodeFor(result.exitCode, result.timedOut, hasResults);
  const meta = {
    runner: 'pytest',
    startedAt: startedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    durationSeconds: Math.round(result.durationMs / 100) / 10,
    project: repo,
    cwd,
    command,
    venv,
    pytestExitCode: result.exitCode,
    timedOut: result.timedOut,
    resultsFileFound: hasResults,
    qaExitCode: code,
    node: process.version,
    python: pythonVersion(),
    variableNames: Object.keys(childEnv).sort(),
    git: gitInfo(repo),
  };
  writeFileSync(join(outDir, 'meta.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');

  const label = ['all tests passed', 'test failures', 'usage error', 'infrastructure problem'][code];
  console.log(`\nqa pytest finished: ${label} (exit ${code}) in ${meta.durationSeconds}s`);
  if (result.exitCode === 5) console.log('pytest collected no tests (check --cwd, --markers and the test folder).');
  if (!hasResults) console.log('No results.json was produced; see pytest.log in the run folder.');
  if (result.timedOut) console.log(`The run was stopped after ${timeoutMin} minutes.`);
  console.log(`Run dir: ${outDir}`);
  console.log(`Report:  qa report --run ${outDir}`);
  return code;
}
