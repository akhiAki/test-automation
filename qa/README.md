# qa - QA automation CLI

Runs the Playwright suite of a target project, saves the raw results, and builds a
human-readable report. No model is needed for any of this.

## Design choices

- **Zero runtime dependencies.** Only Node built-ins, so the tool is trivial to move into the
  offline company network.
- **No build step.** The code is TypeScript that Node runs directly (native type stripping,
  Node 22.18 or newer). Because of that:
  - use `import type` for types, and write the `.ts` extension in relative imports;
  - use only erasable TypeScript (no `enum`, no `namespace`, no constructor parameter properties).
- **Type checking, lint and format** are dev-only tools: `typescript`, `@types/node`, `oxlint`, `oxfmt`.
- **Tests** use Node's built-in test runner (`node:test`), so they need no extra packages.

## One-time setup (Zone A, internet)

```
cd qa
yarn add -D typescript @types/node oxlint oxfmt
```

Commit the resulting `yarn.lock`. Do not hand-edit versions.

## Commands

```
node src/cli.ts help
node src/cli.ts version
node src/cli.ts run --project <path-to-project> [--grep <pattern>] [--pw-project <name>] [-- <extra playwright args>]
node src/cli.ts report [--run <run-folder>] [--format md,html]
```

After `yarn install`, the same commands work as `yarn qa <command>`.

### `qa run`

Executes `yarn playwright test` inside the target project with the `list`, `json` and `html`
reporters, and stores everything in `runs/<timestamp>/` (git-ignored):

| File | Content |
|---|---|
| `results.json` | Raw Playwright JSON results (input of `qa report`) |
| `html-report/` | Playwright HTML report |
| `artifacts/` | Traces, screenshots, videos |
| `playwright.log` | Full console output |
| `meta.json` | Start/end time, duration, exit codes, versions, git branch/commit (no secrets) |

Use `--dry-run` first to see the exact command without executing anything.

Exit codes: `0` all passed, `1` test failures, `2` usage error, `3` infrastructure problem
(timeout, crash, no results file).

The staging URL and any credentials come from the target project's own `.env` and Playwright
config. `qa` never reads or prints them.

### `qa report`

Reads `results.json` (and `meta.json`) of a run and writes `report.md` and `report.html` into the
run folder: verdict, counts, failures with error text and links to traces/screenshots, flaky
tests, and the ten slowest tests. Without `--run` it uses the newest run in `runs/`.

The HTML report is a single self-contained file (light and dark mode, right-to-left text such as
Persian test titles is displayed correctly). Labels are in English.

## Checks and tests

```
yarn test
yarn typecheck
yarn lint
yarn fmt:check
```

Without installing anything, the tests also run directly: `node --test "test/*.test.ts"`.

The tests (`test/`) cover the results parser and the report renderers with invented sample data
(`test/fixtures.ts`). They do not replace a check against a real Playwright run.

## Status

| Part | State |
|---|---|
| T8a scaffold, `help`, `version` | done |
| T8b `qa run` (execute Playwright, save raw JSON) | done (verify on a real project) |
| T8c `qa report` (Markdown/HTML report) | done (verify on a real run) |
| T8d parser and report tests with sample data | done |
