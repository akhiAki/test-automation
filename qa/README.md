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

## One-time setup (Zone A, internet)

```
cd qa
yarn add -D typescript @types/node oxlint oxfmt
```

Commit the resulting `yarn.lock`. Do not hand-edit versions.

## Usage

The CLI itself needs no installed packages:

```
node src/cli.ts help
node src/cli.ts version
```

After `yarn install`, the same commands work as `yarn qa help`.

## Checks

```
yarn typecheck
yarn lint
yarn fmt:check
```

## Status

| Part | State |
|---|---|
| T8a scaffold, `help`, `version` | done |
| T8b `qa run` (execute Playwright, save raw JSON) | planned |
| T8c `qa report` (Markdown/HTML report) | planned |
| T8d parser tests with sample data | planned |
