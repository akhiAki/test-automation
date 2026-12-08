# QA Automation Platform - Roadmap

Self-hosted, offline-first AI-assisted QA platform: reads code, writes documentation,
runs and analyzes Playwright (E2E-first) tests, proposes new/updated tests from git
changes, runs offline security scans, and files GitLab merge requests / issues only
after human approval.

This file is the single source of truth for progress. Tick a box only when its
acceptance criterion is met. One task = one commit.

## Principles

1. **Offline-first.** The company network has no internet. Everything is prepared in
   Zone A (internet) and moved to Zone B (company network) as a transfer bundle with a
   manifest and SHA256 checksums.
2. **Model-agnostic.** All model details live in one file (`config/model-profile.yaml`).
   The AI infrastructure may change; nothing else may depend on a specific model.
3. **Deterministic first, AI for interpretation.** Test runs, git diff, lint, type
   checks, security scans and login are scripts. The model explains, proposes, drafts.
4. **Human in the loop.** AI output goes to a branch / draft merge request / draft
   issue. Nothing is merged or published automatically.
5. **Gates before review.** Generated tests must pass type check, lint, repeat runs
   and a banned-pattern check before a human sees them.
6. **Small steps.** Each task is independently reviewable and revertible.
7. **Readable outputs.** Reports are Markdown/HTML for humans, not bare JSON.

## Zones

| Zone | Network | Purpose |
|---|---|---|
| A | Internet | Download, build, verify and package dependencies, docs, scanner databases |
| B | Company LAN (self-hosted GitLab, staging, model server) | Install from bundle, run, review |

## Model contract (what the platform needs from the AI server)

- Stable base URL exposing an OpenAI-compatible `/v1` API
- Model id (ideally a stable alias)
- Context size (agent use needs roughly 32k tokens or more)
- Tool-calling support
- API key, if any

## Phases

Legend: `[ ]` todo, `[x]` done. "Model-dependent" means the phase must wait for the AI
infrastructure update to settle.

### Phase 0 - Decisions and inventory (model-dependent: no)
- [x] T1 Create working branch `cloud-develop` from `develop`
- [x] T2 Commit this roadmap
- [ ] Answer the open questions below
- [ ] Agree on the model contract with the AI server owner

**Done when:** open questions answered and the roadmap approved.

### Phase 1 - Foundation (model-dependent: no)
- [x] T3 Repository skeleton (README, .gitignore, folder layout)
- [x] T4 Model profile template (`config/model-profile.example.yaml`)
- [x] T5 Knowledge folder: E2E rules and golden example test
- [x] T6 `AGENTS.md` for this repository
- [x] T7 Model qualification suite (3 prompts + scorecard) - files ready; first scored run belongs to Phase 5
- [ ] T8 `qa` CLI step 1: run Playwright, parse results, write a readable report
- [ ] T9 Allure Report integration (offline)
- [ ] T10 GitLab helper (`glab` or API) with draft merge request / issue templates

**Done when:** the CLI runs the E2E suite on a developer machine and produces a
human-readable report without any model.

### Phase 2 - Offline documentation library (model-dependent: no)
- [ ] Doc sources pinned to project versions (Playwright 1.64.1, Material UI, React, Django, GitLab)
- [ ] Download/convert script (Zone A) and `INDEX.md` generator
- [ ] Local search helper over the docs folder

**Done when:** an agent can answer a Playwright API question using only the local docs.

### Phase 3 - Offline security tooling (model-dependent: no)
- [ ] Semgrep CE rules, Gitleaks, Trivy/OSV-Scanner (with offline databases)
- [ ] Bandit and pip-audit for Python/Django projects
- [ ] OWASP ZAP baseline scan against staging
- [ ] Unified, readable security report

**Done when:** a scan runs in Zone B with no internet and yields one report.

### Phase 4 - Agent runtime offline (model-dependent: connection no, quality yes)
- [ ] OpenCode verified with the network disconnected (fallback: Aider via offline wheelhouse)
- [ ] Offline packaging of the agent, `@playwright/mcp` and Playwright agents definitions
- [ ] Transfer bundle builder (Zone A) and installer (Zone B) with manifest + checksums

**Done when:** a clean Zone B machine installs the agent from the bundle and reaches the model server.

### Phase 5 - Model qualification (model-dependent: yes)
- [ ] Run the qualification suite (`knowledge/qualification/`) against the current model
- [ ] Record results per model id; define go / no-go thresholds

**Done when:** a scored result exists for the model that will be used.

### Phase 6 - AI analysis (model-dependent: yes)
- [ ] Failure analysis for failed E2E tests
- [ ] Per-project context pack from the knowledge repository
- [ ] Per-module summaries cached by file hash (documentation and Q&A)

### Phase 7 - AI test generation (model-dependent: yes)
- [ ] Versioned prompt templates + golden examples
- [ ] Automatic gates (type check, lint, repeat runs, banned patterns)
- [ ] Draft merge request creation, with prompt version and model id recorded

### Phase 8 - Orchestration (model-dependent: slightly)
- [ ] n8n scheduling and approval flow
- [ ] Run folders with prompt, inputs, transcript, diff and report per run

### Phase 9 - Maintenance (model-dependent: no)
- [ ] Periodic (monthly) transfer bundle refresh, including scanner databases

## Open questions

1. Which machine has internet access (OS, Node version)? Is it the same as the one running this chat?
2. Is the development machine (`C:\LocalAI`) inside the company network, together with Docker and n8n?
3. Does the company have an internal package registry (Nexus, Verdaccio, GitLab Package/Container Registry)?
4. External-storage limits: size, allowed file types, mandatory scanning?
5. Self-hosted GitLab version; can project/group access tokens be created?
6. What changes in the AI infrastructure, and when does it finish?
7. Language for the `qa` CLI: Node/TypeScript (proposed) or Python?

## Working assumptions (until answered)

- Staging base URL is provided by the user's own `.env`; this repository never stores it.
- Login (Keycloak) is handled by the user outside this platform.
- Scheduled runs happen on the user's own machine.
- Package manager for JS/TS projects is Yarn.
