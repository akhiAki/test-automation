# QA Automation Platform - Roadmap (v2)

Self-hosted, offline-first, AI-assisted QA platform for frontend, backend and full-stack web
applications. It runs and analyzes tests, produces readable reports, drafts new or updated
tests from git changes, runs offline security scans, and files GitLab merge requests / issues
only after human approval.

This file is the single source of truth for progress. Tick a box only when its acceptance
criterion is met. One task = one commit.

## Principles

1. **Offline-first.** The company network is isolated. Everything is prepared in Zone A and moved
   to Zone B as a transfer bundle with a manifest and SHA256 checksums.
2. **Model-agnostic.** All model details live in one file (`config/model-profile.yaml`). The AI
   infrastructure may change; nothing else may depend on a specific model.
3. **Deterministic first, AI for interpretation.** Test runs, git diff, lint, type checks, scans
   and login are scripts. The model explains, proposes and drafts.
4. **Human in the loop.** AI output goes to a branch / draft merge request / draft issue. Nothing
   is merged or published automatically.
5. **Gates before review.** Generated tests must pass type check, lint, repeat runs and a
   banned-pattern check before a human sees them.
6. **Small steps.** Each task is independently reviewable and revertible.
7. **Readable outputs.** One Allure 3 report across all test layers, plus a short Markdown/HTML
   summary per run.
8. **Project-kind aware.** A project profile says whether a project is frontend, backend or
   full-stack and which runners apply. The platform never assumes a single stack.

## Zones

| Zone | Network | Purpose |
|---|---|---|
| A | Internet (the development machine used for planning) | Download, build, verify and package dependencies, docs, scanner databases |
| B | Isolated company network (self-hosted GitLab, staging, model server) | Install from bundle only, run, review |

Open: which machine runs tests and scheduled runs (see open questions).

## Scope: what is tested

| Kind | Stack today | Test layers |
|---|---|---|
| Frontend | React 19, MUI 9, Vite, Mapbox GL / MapLibre GL | Playwright E2E (main focus), Playwright component tests, visual regression, accessibility (axe), map-specific checks |
| Backend | Python, Django, REST API (Node.js possible later) | pytest + pytest-django, API tests, OpenAPI-based API tests (Schemathesis), static analysis, security scans |
| Full-stack | Frontend + backend together on staging | Playwright E2E with data seeding through the API, UI-vs-API cross checks, smoke suite |
| Cross-cutting | All | Offline security scans, Allure 3 reporting, AI analysis and test drafting |

## Architecture notes

- **Project profile** (`config/projects/<name>.yaml`): kind, path, runners (type, working directory,
  command), environment-variable names for URLs, knowledge and docs sets. Real files are
  git-ignored; examples are tracked.
- **Runners:** `playwright`, `pytest`, `vitest`/`jest` (Node backend later), `schemathesis`. Each
  runner writes Allure results (`allure-playwright`, `allure-pytest`, `allure-vitest`) and, where
  useful, its native format.
- **Reporting:** Allure 3 (Node, no Java) combines the results of every runner into one report.
  History is kept in a JSON Lines file (`historyPath`); the single-file option eases transfer.
  `qa report` stays as a quick per-run summary and as compact input for the AI.
- **Map testing (frontend):** WebGL must work in headless browsers; wait for the map idle event,
  not for timeouts; fixed viewport and deterministic data; stub style/tile requests with fixtures
  (also required in an isolated network: Mapbox GL needs its token and services, MapLibre can use
  a self-hosted tile source); expose a test hook to read map state; screenshot comparisons with
  masks and tolerances.
- **Offline bundle:** npm packages (Yarn offline cache), Python wheels (wheelhouse matching the
  target OS and Python version), Playwright browsers, Allure 3, docs sets, scanner databases,
  container images if Docker is used.

## Model contract (what the platform needs from the AI server)

- Stable base URL exposing an OpenAI-compatible `/v1` API
- Model id (ideally a stable alias)
- Context size (agent use needs roughly 32k tokens or more)
- Tool-calling support
- API key, if any

## Phases

Legend: `[ ]` todo, `[x]` done. "Model-dependent" means the phase must wait for the AI
infrastructure update to settle. Items marked (unverified) are written but not yet run on a real machine.

### Phase 0 - Decisions and inventory (model-dependent: no)
- [x] T1 Create working branch `cloud-develop` from `develop`
- [x] T2 Commit the roadmap
- [ ] Answer the open questions below
- [ ] Agree on the model contract with the AI server owner

### Phase 1 - Foundation (model-dependent: no)
- [x] T3 Repository skeleton
- [x] T4 Model profile template
- [x] T5 Knowledge folder: E2E rules and golden example (samples)
- [x] T6 `AGENTS.md`
- [x] T7 Model qualification suite (files; first scored run is in Phase 8)
- [x] T8 `qa` CLI: `run`, `report`, tests (unverified on a real project)
- [ ] T9 Allure 3 integration: evaluate in Zone A, `qa run` option for `allure-playwright`, `qa allure` command (generate, history file, single-file report)
- [ ] T10 Project profiles: `config/projects/*.example.yaml` (kind, runners, env var names) and `qa projects`
- [ ] T11 GitLab helper (`glab` or API) with draft merge request / issue templates
- [ ] Install dev tooling (`yarn add -D typescript @types/node oxlint oxfmt`) and commit `yarn.lock`

**Done when:** a frontend project can be run through a profile and produces an Allure report
plus the quick summary, with history kept between runs.

### Phase 2 - Frontend layer (model-dependent: no)
- [ ] Conventions for Playwright E2E and component tests (rules + golden examples per kind)
- [ ] Map testing kit: headless WebGL settings, idle-wait helper, tile/style stubbing, screenshot tolerances (Mapbox GL and MapLibre GL)
- [ ] Accessibility checks with axe
- [ ] Visual regression conventions (baselines, masks, thresholds)

### Phase 3 - Backend layer (model-dependent: no)
- [ ] `pytest` runner: pytest-django project template, `allure-pytest`, coverage
- [ ] API tests (pytest or Playwright APIRequestContext) with conventions and golden examples
- [ ] OpenAPI-based API tests with Schemathesis (needs an OpenAPI schema, for example from drf-spectacular)
- [ ] Node.js backend adapter (Vitest/Jest + supertest) as an optional later runner

### Phase 4 - Full-stack layer (model-dependent: no)
- [ ] Test data seeding and cleanup through the backend API
- [ ] Cross-layer checks (UI action vs API response)
- [ ] Smoke suite for staging

### Phase 5 - Offline documentation library (model-dependent: no)
- [ ] Doc sets pinned to project versions: Playwright 1.64.1, React, Material UI, Mapbox GL JS, MapLibre GL JS, Django, Django REST framework, pytest, Schemathesis, Allure, GitLab
- [ ] Download/convert script (Zone A) and `INDEX.md` generator
- [ ] Local search helper over the docs folder

### Phase 6 - Offline security tooling (model-dependent: no)
- [ ] Semgrep CE rules, Gitleaks, Trivy/OSV-Scanner (with offline databases)
- [ ] Bandit and pip-audit for Python/Django
- [ ] OWASP ZAP baseline scan against staging
- [ ] Unified, readable security report

### Phase 7 - Offline packaging and agent runtime (model-dependent: connection no, quality yes)
- [ ] OpenCode verified with the network disconnected (fallback: Aider via offline wheelhouse)
- [ ] Offline packaging of the agent, `@playwright/mcp` and Playwright agents definitions
- [ ] Transfer bundle builder (Zone A) and installer (Zone B) with manifest + checksums, covering npm, Python wheels, browsers, Allure, docs and scanner databases

### Phase 8 - Model qualification (model-dependent: yes)
- [ ] Run the qualification suite (`knowledge/qualification/`) against the current model
- [ ] Record results per model id; define go / no-go thresholds

### Phase 9 - AI analysis (model-dependent: yes)
- [ ] Failure analysis for failed tests (frontend, backend, full-stack)
- [ ] Per-project context pack from the knowledge repository
- [ ] Per-module summaries cached by file hash (documentation and Q&A)

### Phase 10 - AI test generation (model-dependent: yes)
- [ ] Versioned prompt templates + golden examples per test layer
- [ ] Automatic gates (type check, lint, repeat runs, banned patterns)
- [ ] Change detection with `git diff`, tests proposed for changed code
- [ ] Draft merge request creation, with prompt version and model id recorded

### Phase 11 - Orchestration (model-dependent: slightly)
- [ ] n8n scheduling and approval flow
- [ ] Run folders with prompt, inputs, transcript, diff and report per run

### Phase 12 - Maintenance (model-dependent: no)
- [ ] Periodic (monthly) transfer bundle refresh, including scanner databases

## Open questions

1. Zones: the development machine used for planning has internet access. Does it also reach the
   model server, staging and GitLab, or must tests and scheduled runs execute on a machine inside
   the isolated network? OS, Node and Python versions of that machine?
2. Backend tests: are OpenAPI schemas available (for example drf-spectacular)? Which database do
   tests use, and can the Django app run locally (virtualenv or Docker) for tests?
3. Maps: how do maps load in the isolated network (self-hosted tiles and styles, or Mapbox services)?
   Which map library does each project use?
4. Which three projects are the first pilot (one frontend, one backend, one full-stack)?
5. Does the company have an internal package registry (Nexus, Verdaccio, GitLab Package/Container Registry)?
6. External-storage limits: size, allowed file types, mandatory scanning?
7. Self-hosted GitLab version; can project/group access tokens be created?
8. What changes in the AI infrastructure, and when does it finish?

## Decisions taken

- `qa` CLI language: Node/TypeScript, zero runtime dependencies (answered, previously open question).
- Reporting: Allure 3 (Node, no Java) instead of a custom history page.
- Login (Keycloak) is handled by the user outside this platform; staging URLs come from each project's own `.env`.
- Package manager for JS/TS projects: Yarn.
