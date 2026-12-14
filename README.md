# test-automation

Self-hosted, offline-first, AI-assisted QA automation platform.

It reads code, writes documentation, runs and analyzes Playwright (E2E-first) and pytest tests, proposes
new or updated tests from git changes, runs offline security scans, and files GitLab merge requests /
issues only after human approval. It works for frontend, backend and full-stack projects, each added by
configuration.

- Progress and the task list: [`docs/ROADMAP.md`](docs/ROADMAP.md)
- Design decisions: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- Install, update, verify, daily use: [`docs/USAGE.md`](docs/USAGE.md)
- Adding projects: [`docs/PROJECTS.md`](docs/PROJECTS.md)

## Layout

The repository root is the install root (see the architecture document for details).

| Path | Purpose |
|---|---|
| `src/` | Tool source (TypeScript, run directly by Node) |
| `python/` | pytest plugin that writes normalized results (loaded by `qa pytest`, never installed in projects) |
| `test/` | Tests of the tool (`*.test.ts` for Node, `python/` for the plugin) |
| `templates/` | Complete project templates and the backend test starter |
| `config/` | Templates (tracked) and machine settings (git-ignored: `.env`, `model-profile.yaml`, ...) |
| `knowledge/` | Rules, golden example tests, model qualification suite |
| `docs/` | Roadmap, architecture, usage, projects |
| `scripts/` | Release, init-layout and update scripts |
| `runs/`, `reports/` | Run records and reports (git-ignored) |
| `projects/`, `tools/`, `docs-library/` | Runtime data on the machine that runs the tool (git-ignored) |

Do not run `git clean -fdx` here: it would delete the runtime data.

## Commands

The tool needs no installed packages to run (Node 22.18 or newer):

```
node src/cli.ts help
node src/cli.ts version
node src/cli.ts run --project <path-to-project> [--grep <pattern>] [--pw-project <name>] [-- <extra playwright args>]
node src/cli.ts pytest --project <path-to-repository> [--requirements <file>] [--settings <module>] [--markers <expr>] [--coverage] [--dry-run]
node src/cli.ts report [--run <run-folder>] [--format md,html]
node src/cli.ts sync --project <path-to-repository> [--branch develop] [--dry-run] [--json]
node src/cli.ts changes --project <path-to-repository> [--from <commit>] [--mark] [--patch] [--json]
```

- `run` executes `yarn playwright test` inside the target project (reporters `list`, `json`, `html`) and
  stores `results.json`, `html-report/`, `artifacts/`, `playwright.log` and `meta.json` in
  `runs/<timestamp>/`. Use `--dry-run` first to see the exact command. Exit codes: 0 all passed,
  1 test failures, 2 usage error, 3 infrastructure problem.
- `pytest` runs a Django/pytest backend suite in its own virtual environment (created and filled
  automatically; QA packages come from `templates/backend-starter/requirements-qa.txt`, never from the
  project's requirements). It passes the database URL, settings module, base URL and write permission
  through environment variables named by `--db-url-env`, `--base-url-env`, `--settings` and
  `--allow-writes`, runs with `pytest-xdist` (`--xdist`), optional coverage, and writes `results.json`
  (normalized format), `meta.json` and logs into `runs/<timestamp>/`. Values of variables are never
  printed. Same exit codes as `run`.
- `report` reads a run made by `run` or `pytest` and writes `report.md` and `report.html` (verdict,
  counts, failures with error text and artifact links, flaky tests, slowest tests). Without `--run` it
  uses the newest run.
- `sync` fetches the project's `develop` and fast-forwards it. It never modifies the repository in any
  other way and stops (exit 3) on another branch, local changes to tracked files, local commits not on
  the remote, or diverged history. The first sync records a baseline commit in the project's state
  folder (`projects/<name>/state` when the clone folder is named `repo`, otherwise
  `runs/_state/<folder>`), and reports whether dependency files changed.
- `changes` summarizes the changes since the baseline (or `--from`): commits, files classified as
  source, test, style, docs, dependency, migration or config, and where tests may be missing (by file
  naming convention). Output: `changes.md`, `changes.json` and, with `--patch`, a size-limited
  `changes.patch`. `--mark` records the end of the range as reviewed, so the next run starts there.

`sync`, `changes` and `report` accept `--json` or write machine-readable files. Staging URLs and
credentials come from the target project's own `.env` and Playwright config; the tool never reads or
prints them.

## Development

- Zero runtime dependencies so far (Node built-ins only). Code is erasable TypeScript run by Node's
  native type stripping: use `import type` and write the `.ts` extension in relative imports; no
  `enum`, `namespace` or constructor parameter properties.
- Tests: `node --test "test/*.test.ts"` (48 tests; the git tests create temporary repositories and need
  `git` on the PATH) and `python -m unittest discover -s test/python` (6 tests, standard library only).
  The same commands exist as `yarn test` and `yarn test:py`.
- One-time setup on a machine with internet or a package mirror:
  `yarn add -D typescript @types/node oxlint oxfmt`, then commit `yarn.lock`; this enables `yarn typecheck`,
  `yarn lint` and `yarn fmt:check`.
- One task = one commit; tick the matching box in `docs/ROADMAP.md`.

## Verification status

The Node and Python tests, `sync`, `changes`, `run` and `pytest` (the latter two with stand-in `yarn` and
`pytest` programs) were executed on Linux with Node 22. Not yet verified: the PowerShell scripts, anything
Windows-specific, and real Playwright, pytest, Django and Allure runs. The checklist in
[`docs/USAGE.md`](docs/USAGE.md) covers these on the target machine.

## Branches

- `develop`: integration branch.
- `cloud-develop`: working branch for the initial build-out; merged into `develop` after review.
