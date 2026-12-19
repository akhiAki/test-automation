# QA Automation Platform - Roadmap (v3.4)

Self-hosted, offline-first, AI-assisted QA platform for frontend, backend and full-stack web
applications. It runs and analyzes tests, produces readable reports, proposes new or updated tests
and documentation from git changes, runs offline security scans, and files GitLab merge requests /
issues only after human approval.

Design details: `docs/ARCHITECTURE.md`. Operating the tool: `docs/USAGE.md`. Adding projects:
`docs/PROJECTS.md`. This file is the single source of truth for progress. Tick a box only when its
acceptance criterion is met. One task = one commit.

## Principles

1. Offline-first: prepared on machine A, run on machine B (isolated network). Only tool code travels.
2. Model-agnostic: all model details in `config/model-profile.yaml`.
3. Deterministic first, AI for interpretation. Scripts do the work; the model explains and drafts.
4. Human in the loop: AI work goes to local branches / draft MRs; nothing is pushed or merged automatically.
5. Gates before review: type check, lint, repeat runs, banned patterns.
6. Small steps, one task per commit.
7. Readable outputs: one Allure 3 report across test layers plus a short Markdown/HTML summary.
8. Generic and project-kind aware: projects are added by configuration (profile + context).
9. One project at a time: no command spans projects.
10. English only for now.

## Scope

| Kind | Stack today | Test layers |
|---|---|---|
| Frontend | React 19, MUI 9, Vite, MapLibre GL | Playwright E2E (main), component tests, visual regression, accessibility (axe), map checks |
| Backend | Python, Django, DRF | pytest, pytest-django, pytest-xdist, pytest-cov, factory_boy, responses, requests (Node.js later) |
| Full-stack | Frontend + backend on staging | Playwright E2E with data seeding via API, UI-vs-API checks, smoke suite |
| Cross-cutting | All | Offline security scans, Allure 3, AI analysis and test drafting |

## Phases

Legend: `[ ]` todo, `[x]` done. (sandbox) = executed on Linux with Node 22 and stand-in programs or fake
servers, not yet on machine B. (unverified) = written but never executed.

### Phase 0 - Decisions
- [x] T1 Working branch `cloud-develop`
- [x] T2 Roadmap
- [x] T9 Architecture decisions (`docs/ARCHITECTURE.md`)
- [ ] Answer the open questions below
- [x] Model contract: OpenAI-compatible API with an API key; the model reports a 131072-token context window

### Phase 1 - Foundation
- [x] T3 Repository skeleton
- [x] T4 Model profile template (generic; real values stay in the git-ignored copy)
- [x] T5 Sample E2E rules and golden example
- [x] T6 `AGENTS.md`
- [x] T7 Model qualification suite (files; first scored run in Phase 8)
- [x] T8 `qa run`, `qa report` and tests (sandbox; real Playwright unverified)
- [x] T10 Root layout: tool code at the repository root
- [x] T11 Delivery v0: `scripts/release.ps1`, `scripts/init-layout.ps1`, `scripts/update.ps1`, `docs/USAGE.md` (unverified: PowerShell was not available for testing)
- [x] T13a Project templates: `project.yaml` per kind, `.env.example`, `context/`, `agent/`, `docs/PROJECTS.md`
- [x] T13b Backend starter `templates/backend-starter/` (unverified against a real Django project)
- [x] T15 `qa sync` and `qa changes` with tests (sandbox, real git repositories)
- [x] Growth control: `qa du`, `qa clean` (venv, node_modules, git work trees), `qa prune` (old runs and update backups) with tests (sandbox)
- [x] `qa model-check`: model list and context size, chat with timing, tool calling, JSON answer, optional long prompt; API key by variable name (sandbox, against fake servers)
- [x] Verification pass: 70 Node tests and 6 Python tests pass in the sandbox; process-tree timeout bug and a model-check initialization bug fixed
- [ ] Owner: run the verification checklist of `docs/USAGE.md` on machine B and report results, including `qa model-check`
- [ ] T12 Config and paths loader, `.env` layering, `qa doctor`, `qa init` (adds the `yaml` dependency; needs `yarn add yaml` and `yarn.lock` from machine A)
- [ ] T14 Command catalog `catalog/commands.yaml`, `qa commands`, `--print`, `--json` step contract, generated `docs/COMMANDS.md`
- [ ] T16 Allure 3 integration (`qa allure`, history file, single-file report)
- [ ] T17 GitLab helper (`glab` or API) with draft MR / issue templates
- [ ] `qa archive` (move a finished project out of the working set)
- [ ] Install dev tooling (`yarn add -D typescript @types/node oxlint oxfmt`) and commit `yarn.lock`; then run `yarn typecheck` once (types were never checked)

**Done when:** machine B can install the tool from a release zip, `qa doctor` passes, and a project
can be added from a profile, synced, tested and reported.

### Phase 2 - Frontend layer
- [ ] Playwright E2E and component test conventions, golden examples
- [ ] Map testing kit for MapLibre GL: headless WebGL, idle wait, tile/style stubbing, screenshot tolerances
- [ ] Accessibility (axe) and visual regression conventions

### Phase 3 - Backend layer (built from scratch; tests live in each project's `tests/`)
- [x] pytest-django starter template (T13b)
- [x] `qa pytest` runner: own venv, QA packages kept out of the project, environment variables by name, `xdist`, coverage, Allure output option, normalized results via `python/qa_results.py` (sandbox, with a stand-in pytest; real pytest, xdist and Django unverified)
- [ ] Adopt the starter in a real backend project and fix what it shows
- [ ] API test conventions and golden examples taken from real project tests
- [ ] Optional: OpenAPI-based tests with Schemathesis (needs a schema, for example from drf-spectacular)
- [ ] Node.js backend adapter (Vitest/Jest + supertest), later

### Phase 4 - Full-stack layer
- [ ] Data seeding and cleanup through the backend API
- [ ] Cross-layer checks and a staging smoke suite

### Phase 5 - Offline documentation library (external tools only)
- [ ] Doc sets pinned to versions: Playwright 1.64.1, React, MUI, MapLibre GL JS, Django, DRF, pytest and plugins, Allure, GitLab
- [ ] Import script (machine A), manifests, indexes, `qa docs search|get`, configurable `docs.source`

### Phase 6 - Offline security tooling
- [ ] Semgrep CE, Gitleaks, Trivy/OSV-Scanner, Bandit, pip-audit, ZAP baseline, unified report

### Phase 7 - Agent runtime on machine B
- [ ] OpenCode CLI (not the desktop app) verified offline on Windows 10; fallback Aider
- [ ] Playwright agents and `@playwright/mcp` available offline
- [ ] Verify Allure and reporters resolve from the tool's own `node_modules` without touching projects

### Phase 8 - Model qualification (model-dependent)
- [x] Prerequisite: the model server is known (OpenAI-compatible, key required, 131072-token context) and `qa model-check` exists
- [ ] Run `qa model-check` on machine B and record the capabilities in the model profile
- [ ] Run the qualification suite (`knowledge/qualification/`) directly through the API, score it, record go / no-go per model id

### Phase 9 - AI analysis (model-dependent)
- [ ] Failure analysis, project context packs, cached module summaries, Q&A about code

### Phase 10 - Change-driven testing and generation (model-dependent)
- [x] Change detection foundation: `qa sync` and `qa changes` (T15)
- [ ] Import-based impact mapping (today: file-name conventions only)
- [ ] Propose new tests, update existing tests and documentation on a local workflow branch (worktree)
- [ ] Gates before review; prompt version and model id recorded

### Phase 11 - Interaction and orchestration
- [ ] Task cards and lifecycle (draft to done), `qa task`
- [ ] `qa serve`: local HTTP bridge exposing only catalog steps (token, local/Docker-only interface, async jobs)
- [ ] n8n in Docker: one HTTP Request node per catalog step, forms or chat for input and approval, notifications; verify container-to-host reachability on machine B

### Phase 12 - Maintenance
- [ ] Monthly refresh of docs library and scanner databases; release and update routine

## Open questions

1. Are full-stack applications one repository (frontend/ and backend/ folders) or two repositories?
2. Python 3 minor version on machine B (documentation and tool versions only).
3. Personal chat environment for input and approval: n8n chat/forms only, or also a separate chat UI?
4. Which test databases are available on machine B for backend tests?
5. Internal package registry details (Verdaccio mirrors for allure, allure-playwright, opencode-ai?).
6. External-storage limits for the release zip (size, allowed types, scanning).
7. Self-hosted GitLab version; can project access tokens be created?
8. Is the model server stable now, or will it change again? (The model id and address are only in the git-ignored profile.)

## Decisions taken

- Tool: Node/TypeScript, run directly by Node; one small dependency (`yaml`) is accepted.
- Reporting: Allure 3 (Node, no Java). `qa report` stays as the quick per-run summary for all runners.
- Layout: repository root is the install root; runtime data is git-ignored; no `QA_HOME`.
- Projects: `projects/<name>/repo` (develop, auto-pulled, not versioned) plus `work/` worktrees; profiles and context versioned in an internal GitLab repository.
- Backend tests: pytest, pytest-django, pytest-xdist, pytest-cov, factory_boy, responses, requests (djangorestframework is the project's own); tests live inside each backend repository under `tests/`; QA packages are installed into the project's `.venv`, not its requirements; results are normalized by a plugin loaded through `PYTHONPATH`.
- Model: a Qwen 4 class model (35B total, A3B active) behind an OpenAI-compatible gateway that requires an API key; the key lives only in `config/.env`; addresses and model ids live only in the git-ignored `config/model-profile.yaml`.
- OpenCode: CLI, not the desktop app.
- n8n: Docker, talking to the tool through the `qa serve` bridge (n8n npm installs are deprecated from n8n 3.0, support Node 20.19 to 24.x only, and the Execute Command node is off by default since n8n 2.0). Fallback: native n8n on Node 24.
- Login (Keycloak) is handled by the owner; staging URLs come from each project's `.env`.
- JS/TS package manager: Yarn.
