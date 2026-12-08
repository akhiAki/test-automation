# test-automation

Self-hosted, offline-first, AI-assisted QA automation platform.

It reads code, writes documentation, runs and analyzes Playwright (E2E-first) tests,
proposes new or updated tests from git changes, runs offline security scans, and
files GitLab merge requests / issues only after human approval.

Progress and the task list live in [`docs/ROADMAP.md`](docs/ROADMAP.md).

## Design in one paragraph

Deterministic scripts do the work (run tests, diff, lint, type check, scans). A local,
OpenAI-compatible model only interprets results and drafts proposals. Everything is
prepared on an internet-connected machine (Zone A) and moved to the company network
(Zone B) as a verified transfer bundle. All model details live in one file, so the AI
infrastructure can change without touching anything else.

## Layout

| Path | Purpose |
|---|---|
| `config/` | Templates and settings (model profile, project registry). Real secrets are never committed. |
| `knowledge/` | Rules, golden example tests, prompt templates, per-project context. |
| `qa/` | The `qa` command-line tool (test runs, diff analysis, reports). |
| `scripts/` | Setup, bundle-building and install scripts. |
| `docs/` | Roadmap and documentation. |
| `runs/` | Output of each run (git-ignored). |
| `reports/` | Generated human-readable reports (git-ignored). |

## Conventions

- JavaScript/TypeScript tooling uses **Yarn**. Linting/formatting uses **Oxc** (`oxlint`, `oxfmt`).
- One task = one commit. Tick the matching box in `docs/ROADMAP.md` when its acceptance criterion is met.
- Secrets (`.env`, API keys, tokens, `config/model-profile.yaml`) are git-ignored.
- AI output goes to a branch / draft merge request / draft issue. Nothing is merged automatically.

## Branches

- `develop`: integration branch.
- `cloud-develop`: working branch for the initial build-out; merged into `develop` after review.
