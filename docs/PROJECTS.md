# Projects

How a project is described to the tool, and how to add one. A project is any internal application that
is tested: frontend, backend, or full-stack. Projects are added by configuration only.

## Folder of one project

```
projects/<name>/
  project.yaml   profile (versioned)
  .env           secrets and URLs (not versioned)
  agent/         instructions.md, permissions.yaml (versioned)
  context/       overview, architecture, test strategy, conventions, environments, glossary, known issues (versioned)
  tasks/         task cards (versioned)
  repo/          clone of the project, branch develop (not versioned)
  work/          worktrees for AI changes (not versioned)
  .venv/         Python environment (not versioned)
  state/         history and caches (not versioned)
```

The complete templates are in `templates/project/`:

| Template | Becomes |
|---|---|
| `project.frontend.yaml`, `project.backend.yaml`, `project.fullstack.yaml` | `project.yaml` (pick the kind) |
| `.env.example` | `.env` |
| `agent/instructions.md`, `agent/permissions.yaml` | `agent/` |
| `context/*.md` | `context/` |

## Add a project by hand (until `qa init` exists)

Run from the tool root on the machine that runs the tool (PowerShell). Example for a backend called `my-api`:

```
New-Item -ItemType Directory -Force projects/my-api | Out-Null
Copy-Item templates/project/project.backend.yaml projects/my-api/project.yaml
Copy-Item templates/project/.env.example projects/my-api/.env
Copy-Item templates/project/agent projects/my-api/agent -Recurse
Copy-Item templates/project/context projects/my-api/context -Recurse
git clone --branch develop <repository-url> projects/my-api/repo
```

Then edit `projects/my-api/project.yaml` and `projects/my-api/.env`, and install the project's
dependencies inside `repo/` (`yarn install`) or, for Python, create `projects/my-api/.venv` and install
the requirements there. Commit the versioned files in the `projects/` repository.

## Markers in the templates

- `TODO(owner)`: only a human knows it (URLs, hosts, accounts, business rules).
- `TODO(model)`: the agent can fill it in by reading the repository. It will be asked to do so and the
  result is reviewed by you.

## `project.yaml` reference

| Field | Meaning |
|---|---|
| `schema_version` | Format version of the file; `qa migrate` upgrades older files |
| `name`, `description`, `kind` | Folder name, one-line purpose, `frontend`, `backend` or `fullstack` |
| `repo` / `repos` | One repository, or several (each cloned into `repo/<id>/`); `branch` defaults to `develop` |
| `repo.token_env` | Name of the environment variable that holds a read-only token |
| `workspace.mode` | `worktree` (AI work in `work/`) or `in-repo` |
| `workspace.branch_prefix` | Prefix of local AI branches (never pushed) |
| `sync.reinstall_on_lock_change` | Reinstall dependencies when lock or requirements files change |
| `environments.*` | Names of environment variables holding URLs (`*_env`), never the URLs |
| `frontend.*` | Package manager, map library, whether tiles are stubbed, optional checks |
| `backend.*` | Python interpreter, requirement files, Django settings, test database variable and host allow/deny lists |
| `seed.*` | How test data is created for full-stack tests |
| `runners[]` | Test suites: `id`, `type` (`playwright`, `pytest`), `cwd` relative to `repo/`, options such as `pw_projects`, `grep`, `markers`, `xdist`, `coverage`, `timeout_min` |
| `reports.*` | Allure on/off, how many days of runs to keep |
| `tests.*` | Where test files live in the repository |

Rules: values ending in `_env` are variable names. URLs, hosts of real databases, tokens and passwords
never go into `project.yaml`, context files or agent files.

## One repository or two

A full-stack application may be one repository with `frontend/` and `backend/` folders (Option A, the
default in the template) or two repositories (Option B, the commented `repos:` block). Tell the tool
which one applies; everything else stays the same.

## Status

The templates are complete, but the tool does not read `project.yaml` yet. The configuration loader,
`qa init` (which copies these templates and fills the model-fillable parts) and `qa doctor` come with the
next tasks. Until then `qa run` still takes a project path instead of a project name.
