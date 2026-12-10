# test-automation

Self-hosted, offline-first, AI-assisted QA automation platform.

It reads code, writes documentation, runs and analyzes Playwright (E2E-first) tests, proposes new or
updated tests from git changes, runs offline security scans, and files GitLab merge requests /
issues only after human approval. It works for frontend, backend and full-stack projects, each
added by configuration.

- Progress and the task list: [`docs/ROADMAP.md`](docs/ROADMAP.md)
- Design decisions: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)

## Layout

The repository root is the install root (see the architecture document for details).

| Path | Purpose |
|---|---|
| `src/` | Tool source (TypeScript, run directly by Node) |
| `test/` | Tests of the tool |
| `config/` | Templates (tracked) and machine settings (git-ignored: `.env`, `model-profile.yaml`, ...) |
| `knowledge/` | Rules, golden example tests, model qualification suite |
| `docs/` | Roadmap, architecture, documentation |
| `scripts/` | Setup, release and update scripts |
| `runs/`, `reports/` | Run records and reports (git-ignored) |
| `projects/`, `tools/`, `docs-library/` | Runtime data on the machine that runs the tool (git-ignored) |

Do not run `git clean -fdx` here: it would delete the runtime data.

## Commands

The tool needs no installed packages to run (Node 22.18 or newer):

```
node src/cli.ts help
node src/cli.ts version
node src/cli.ts run --project <path-to-project> [--grep <pattern>] [--pw-project <name>] [-- <extra playwright args>]
node src/cli.ts report [--run <run-folder>] [--format md,html]
```

- `run` executes `yarn playwright test` inside the target project (reporters `list`, `json`, `html`) and
  stores `results.json`, `html-report/`, `artifacts/`, `playwright.log` and `meta.json` in
  `runs/<timestamp>/`. Use `--dry-run` first to see the exact command. Exit codes: 0 all passed,
  1 test failures, 2 usage error, 3 infrastructure problem.
- `report` reads a run and writes `report.md` and `report.html` (verdict, counts, failures with error
  text and artifact links, flaky tests, slowest tests). Without `--run` it uses the newest run.

Staging URLs and credentials come from the target project's own `.env` and Playwright config; the
tool never reads or prints them. Both commands are written from Playwright's documented formats and
still need to be verified on a real project.

## Development

- Zero runtime dependencies so far (Node built-ins only). Code is erasable TypeScript run by Node's
  native type stripping: use `import type` and write the `.ts` extension in relative imports; no
  `enum`, `namespace` or constructor parameter properties.
- One-time setup on a machine with internet or a package mirror:
  `yarn add -D typescript @types/node oxlint oxfmt`, then commit `yarn.lock`.
- Checks: `yarn test` (or `node --test "test/*.test.ts"`), `yarn typecheck`, `yarn lint`, `yarn fmt:check`.
- One task = one commit; tick the matching box in `docs/ROADMAP.md`.

## Branches

- `develop`: integration branch.
- `cloud-develop`: working branch for the initial build-out; merged into `develop` after review.
