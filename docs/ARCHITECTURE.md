# Architecture

Status: decisions agreed with the owner, unless marked (proposed). Progress and tasks live in
`docs/ROADMAP.md`.

## 1. Goals and constraints

- Test frontend apps (React, MUI, MapLibre), backend apps (Python, Django, REST; Node.js later) and
  full-stack web apps, each alone or combined.
- Generic: any internal project is added by configuration, never by changing tool code.
- Machine A (internet) builds the tool. Machine B (isolated network, Windows 10) runs it against
  internal projects. Only tool code travels from A to B. Packages can be installed directly on B
  (pip, npm through Verdaccio).
- Everything is English for now: commands, prompts, reports, task cards.

## 2. Zones and delivery

| What | Built where | Versioned where | How it reaches B |
|---|---|---|---|
| Tool code (this repository) | A | GitHub (later also internal GitLab) | release zip + SHA256 on external storage |
| Project profiles, context, agent config (`projects/<name>/`) | B | internal GitLab repository `qa-projects` | never leaves B |
| Clones, dependencies, state, runs | B | nowhere (git-ignored) | rebuilt on B |

Project names, URLs and context are internal information: they never exist on A or on GitHub.

Update procedure on B: verify the SHA256, run the update script (replaces tracked files, keeps all
git-ignored runtime folders, reinstalls dependencies from Verdaccio), then `qa doctor` and
`qa migrate` (profile files carry a `schema_version`). The previous release zip stays in
`releases/` for rollback. Later option: ship `git bundle` increments into an internal copy of this
repository so B can use `git pull`.

## 3. Layout

The tool repository root is the install root, like a typical frontend project.

```
<root>/
  package.json  yarn.lock  tsconfig.json  .oxlintrc.json ...   tool configuration
  src/                  tool source (TypeScript, run directly by Node)
  test/                 tests of the tool
  catalog/commands.yaml command catalog (see section 7)
  templates/            project profile, context and agent templates (complete examples)
  prompts/              versioned prompt templates
  knowledge/            qualification suite, default rules and golden tests per project kind
  docs/                 ARCHITECTURE, ROADMAP, USAGE, PROJECTS, COMMANDS (generated)
  n8n/workflows/        exported n8n workflows (optional)
  scripts/              init-layout, update, release scripts
  node_modules/         tool dependencies (ignored)

  -- runtime data, git-ignored by the tool repository --
  config/               .env, model-profile.yaml, policy.yaml, paths.yaml (optional)
  tools/                browsers/  venv/  db/  bin/   (not npm packages; survive tool updates)
  docs-library/         offline documentation of external tools only (Playwright, Python, ...)
  runs/<project>/<timestamp>/   full record of every run
  reports/<project>/latest/     reports ready for reading
  projects/             its own git repository (`qa-projects`), see below
```

Paths are relative to the root; there is no `QA_HOME`. Any runtime folder can be relocated through
`config/paths.yaml` (for example `projects/` on a bigger disk).

`projects/` layout (the `qa-projects` repository ignores `*/repo/`, `*/work/`, `*/.venv/`,
`*/.env`, `*/state/`):

```
projects/<name>/
  repo/          clone of the project, branch develop, dependencies installed here (not versioned)
  work/<branch>/ git worktree of the same repository for AI changes (not versioned)
  .venv/         Python environment of the project (not versioned)
  state/         Allure history, summary cache, last reviewed commit (not versioned)
  .env           secrets and URLs of this project (not versioned)
  project.yaml   profile (versioned)
  agent/         agent configuration of this project (versioned)
  context/       project documentation for the agent (versioned)
  tasks/         task cards (versioned)
```

Caution: `git clean -fdx` in the tool repository would delete runtime data. Do not run it.

## 4. Project isolation and growth

- Every command takes one project (`--project`). No command scans or searches across projects.
- The agent starts with its working directory inside that project (`repo/` or `work/<branch>/`) and
  may read only that project plus the read-only shared `docs-library/`.
- Only that project's `.env` is loaded (after `config/.env`). Caches, summaries and history are per project.
- Growth control: shallow clones where full history is not needed; `qa du` (disk usage),
  `qa clean --project X` (dependencies and caches), `qa prune` (old runs by retention policy),
  `qa archive --project X`; disk limits in `policy.yaml`, reported by `qa doctor`.
- The tool never modifies the project repository on `develop`. QA-only dependencies stay outside
  it: Python extras go into `.venv`, and Playwright reporters are loaded from the tool's own
  `node_modules` by absolute path (to be verified on B).

## 5. Sync, change analysis and AI changes

`qa sync --project X` fetches and fast-forwards `develop`. It stops and reports instead of acting
when `repo/` has local changes or the history was rewritten. It records the previous and the new
commit in `state/`, and reinstalls dependencies when lock files changed.

This is the first step of change-driven testing:

1. `sync`: commit range `last_seen..HEAD`.
2. `changes`: files and hunks changed, dependency changes, summary of the diff.
3. Impact mapping: changed source to related tests (naming, imports, later coverage maps).
4. AI proposes: new tests, updates of existing tests, updates of documentation (model-dependent).
5. Changes are committed on a workflow branch, never pushed. The owner reviews and merges.

Workflow branch: name prefix set in `project.yaml` (default `ai/qa-`). Default workspace mode is a
git worktree in `work/<branch>/`: it shares the object store with `repo/`, so it costs only the
working files, creation is fast, and `node_modules` is linked with a junction (no admin rights
needed). This keeps `repo/` on a clean `develop`, so scheduled test runs and `sync` never collide
with AI work in progress. `workspace_mode: in-repo` is available; it locks scheduling while the
agent works.

## 6. Documentation library

`docs-library/` holds only documentation of external tools. Project documentation stays in
`projects/<name>/context/`. Access goes through `qa docs search` and `qa docs get`, never through raw
paths; the source is configured (`docs.source`: a folder now, a server later). Each documentation
set has a manifest (name, version, source, date) and its own index; a local full-text index is built
at import time.

## 7. Command catalog

`catalog/commands.yaml` is the single source of truth: documentation, allowlist and manual recipe.
The tool executes only what is declared there. Each entry: `id`, `title`, `risk`
(read | write-local | network | needs-approval), `inputs`, `steps` (command templates with variables
and working directories), `outputs`, `manual` (a ready-to-paste PowerShell version).

- `qa commands`, `qa commands show <id> [--project X]`, `qa <command> --print` (print instead of run).
- Every run records the expanded commands in `runs/`. `docs/COMMANDS.md` is generated from the catalog.

### Step contract (proposed)

Every step that a workflow engine may call: takes explicit inputs, is idempotent, can print machine
readable output with `--json` (`status`, `summary`, `outputs`, `run_dir`), and uses exit codes
(0 ok, 1 test failures, 2 usage error, 3 infrastructure problem). A step can be re-run alone.

## 8. Human interaction (proposed)

English only for now. Task cards with a lifecycle: draft, planned, approved, running, awaiting
review, done or rejected.

1. Input: a command (`qa task add --project X "..."`), a Markdown card in `tasks/`, or an n8n form / chat.
2. Plan: the model proposes an ordered list of catalog commands with the exact commands.
3. Approval: read-only steps run automatically; write or network steps need explicit approval.
4. Run: everything recorded in `runs/`.
5. Review: committed branch, report and diff; the owner merges.

Natural-language planning depends on the model and comes after model qualification. Explicit commands
work from the start.

## 9. n8n (proposed)

n8n is optional and is used for scheduling, GitLab webhooks, forms or chat input, approval steps,
notifications and monitoring. Each workflow step is one node that calls exactly one catalog step and
passes its JSON output to the next node. Nodes contain no logic. A failing step is visible at its node
and can be retried alone. Workflows are exported to `n8n/workflows/` and versioned. Secrets stay in
the tool's `.env`, not in n8n. Until n8n is in place, Windows Task Scheduler and the command line do
the same job.

Open: how n8n reaches `qa` on B (native install, Docker with mounted folders, or a local HTTP bridge
`qa serve`).

## 10. Security

- Tokens only in `.env` files or Windows environment variables; never in profiles, logs or prompts.
  The agent must not read `.env` files; catalog commands never print them.
- Backend tests refuse to run when the database URL matches a deny rule (for example a staging or
  production host); allow rules are set per project.
- Cloning uses a read-only token. Nothing is pushed automatically.
- Backup: `config/`, versioned parts of `projects/`, `runs/` and `state/`. Everything else is rebuildable.
