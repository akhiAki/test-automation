# Usage

How to build, deliver, install, update, verify and use the tool. Commands are for PowerShell.

- **Machine A:** has internet; builds releases.
- **Machine B:** isolated network (Windows 10); runs the tool against internal projects.

Only the tool code travels from A to B. Project profiles and context are created on B.

## Requirements on machine B

- Node.js 22.18 or newer (managed with nvm) and Git.
- Yarn for projects that use it; Python 3 for backend projects (`pip` must reach your package source).
- Docker only for n8n (later phase).

## 1. Build a release (machine A)

```
git clone https://github.com/akhiAki/test-automation.git
cd test-automation
git checkout cloud-develop
powershell -ExecutionPolicy Bypass -File scripts/release.ps1
```

The script writes two files into `releases/`: `qa-platform-<version>-<commit>.zip` and
`qa-platform-<version>-<commit>.zip.sha256`. Copy **both** to the external storage. Only committed,
tracked files are included.

## 2. First install (machine B)

1. Copy the zip and its `.sha256` file to machine B.
2. Compare the checksum: `Get-FileHash <zip> -Algorithm SHA256` must equal the hash inside the `.sha256` file.
3. Extract so that the tool lands in `E:\qa-platform` (the zip contains a top-level `qa-platform` folder):
   `Expand-Archive <zip> -DestinationPath E:\`
4. If Windows blocks the scripts: `Get-ChildItem E:\qa-platform -Recurse | Unblock-File`
5. Create the runtime folders and check prerequisites:
   ```
   cd E:\qa-platform
   powershell -ExecutionPolicy Bypass -File scripts/init-layout.ps1 -InitProjectsRepo
   ```
6. Edit `config\.env` and `config\model-profile.yaml` (copies of the `.example` files; git-ignored).

## 3. Verification checklist (machine B)

Run from `E:\qa-platform`. Steps 1 to 4 need no installed packages. Report back, for each step, "ok" or the
exact error text. The tool was already tested on Linux with stand-in programs; this checklist is the first
run on Windows with the real tools.

| # | Command | Expected |
|---|---|---|
| 1 | `node src/cli.ts version` | prints `0.1.0` |
| 2 | `node src/cli.ts help` | lists `run`, `pytest`, `report`, `sync`, `changes`, `du`, `clean`, `prune`, `model-check` |
| 3 | `node --test "test/*.test.ts"` | 70 tests pass (needs `git` on the PATH) |
| 4 | `python -m unittest discover -s test/python` | 6 tests pass |
| 5 | `node src/cli.ts model-check --profile config/model-profile.yaml --env-file config/.env` | all lines `[ok]`; see section 5 |
| 6 | `node src/cli.ts du` | prints sizes of the runtime folders |
| 7 | `node src/cli.ts prune` | shows a plan or `Nothing to prune`; deletes nothing |
| 8 | `node src/cli.ts run --project <e2e-project> --dry-run` | prints the command and run folder, executes nothing |
| 9 | `node src/cli.ts run --project <e2e-project> --grep '<one test title>'` | creates `runs\<time>\` with `results.json`, `meta.json`, `playwright.log` |
| 10 | `node src/cli.ts report` | writes `report.md` and `report.html` into that run folder |
| 11 | `node src/cli.ts sync --project <clone-of-a-project> --dry-run` | reports `up-to-date` or `would-update`, changes nothing |
| 12 | `node src/cli.ts changes --project <clone-of-a-project> --from <an older commit>` | writes `changes.md` and `changes.json`, prints the range and test gaps |
| 13 | `node src/cli.ts pytest --project <backend-clone> --requirements requirements.txt --settings <module> --dry-run` | prints the plan: venv, packages, command, variable names |
| 14 | `node src/cli.ts clean --project <name-or-path>` | prints a plan; removes nothing without `--yes` |

Things to look at: in step 9, whether `html-report\` was created (the environment variable that places it is
unverified) and whether non-English test titles work with `--grep`; in step 12, whether the test-gap hints are
useful for your naming conventions; in step 13, the exact command line.

Then, once a backend test database is available, run step 13 without `--dry-run`, followed by
`node src/cli.ts report`. The first real run creates `projects\<name>\.venv` and installs packages with `pip`.

## 4. Update (machine B)

Build and copy a new release as above, then:

```
cd E:\qa-platform
powershell -ExecutionPolicy Bypass -File scripts/update.ps1 -Zip <path-to-new-zip>
```

The script verifies the checksum, saves the code it replaces to `releases\backup-<version>-<time>.zip`,
installs the new code, installs dependencies if the tool has any, runs a smoke test and appends a line to
`releases\history.log`.

It never touches `config` (except the `*.example` files), `projects`, `tools`, `docs-library`, `runs`,
`reports`, `releases` or `node_modules`.

Do not edit tracked files in place (`src`, `docs`, `knowledge`, ...): an update replaces them. Keep local
changes in `config\` or in `projects\<name>\`.

### Roll back

```
powershell -ExecutionPolicy Bypass -File scripts/update.ps1 -Zip releases\backup-<version>-<time>.zip -SkipHash
```

## 5. Check the model server (machine B)

`config\model-profile.yaml` (copy of the example) holds the server address, the model id and the name of the
environment variable that carries the API key. The key itself goes into `config\.env`:

```
QA_MODEL_API_KEY=<the key>
```

Then:

```
node src/cli.ts model-check --profile config/model-profile.yaml --env-file config/.env
node src/cli.ts model-check --profile config/model-profile.yaml --env-file config/.env --long-prompt-tokens 20000
```

The first command checks the model list and the reported context size, a plain answer (with timing and
tokens per second), tool calling and a JSON answer. The second also sends a long prompt and checks that the
model still sees the start of it; begin with 20000 and increase it, preferably when the shared server is idle.
The output ends with suggested values for `limits.context_tokens` and `capabilities` in the profile.
The key is read from the environment variable (or the env file) and is never printed.

## 6. Daily use (what works today)

Commands take a path until the project loader (`qa init`, `qa doctor`) exists. Examples for a project in
`projects\my-api\repo`:

```
# keep the clone up to date and see what changed
node src/cli.ts sync --project projects/my-api/repo
node src/cli.ts changes --project projects/my-api/repo
node src/cli.ts changes --project projects/my-api/repo --mark     # mark the range as reviewed

# backend tests (own virtual environment; QA packages are not added to the project)
node src/cli.ts pytest --project projects/my-api/repo --requirements requirements.txt `
  --settings config.settings_test --env-file projects/my-api/.env --db-url-env MY_API_TEST_DATABASE_URL `
  --markers 'not external' --coverage
node src/cli.ts report

# E2E tests
node src/cli.ts run --project projects/my-web/repo --grep '@smoke'
node src/cli.ts report

# keep disk usage under control (each of these shows a plan first; add --yes to apply)
node src/cli.ts du
node src/cli.ts prune --keep-days 60 --keep-last 5
node src/cli.ts clean --project my-api --target venv,node-modules
```

Notes:

- `sync` stops instead of acting when the clone is on another branch, has local changes to tracked files,
  has commits that are not on the remote, or diverged. If dependency files changed, reinstall them before testing.
- `pytest` passes variables to the tests by name (`--db-url-env`, `--base-url-env`); values are never printed.
  Pass only the project's own `.env` with `--env-file`, never `config\.env`.
- Exit codes of `run` and `pytest`: 0 all passed, 1 test failures, 2 usage error, 3 infrastructure problem.
- `clean` never removes work trees with uncommitted changes unless `--force` is given, and never touches
  `state`, the profile, the context or the clone itself. `prune` only touches folders named like runs and
  `backup-*.zip` files.
- Not built yet: `qa doctor`, `qa init`, project profiles, the command catalog, Allure, GitLab and AI features.
  See `docs/ROADMAP.md`.

## 7. Troubleshooting

| Symptom | Likely cause |
|---|---|
| Script is blocked | Run with `-ExecutionPolicy Bypass` and `Unblock-File` (step 2.4) |
| `qa` fails on a `.ts` file | Node older than 22.18 (`node --version`) |
| `qa run` exits 3 with no `results.json` | Playwright did not start; read `playwright.log` in the run folder |
| `yarn` not found | Install Yarn for the Node version you use (the target project's package manager) |
| `qa sync` says blocked | Read the message: wrong branch, local changes, local commits, or diverged history; fix it in the clone yourself |
| `qa pytest` exits 3 | `pytest.log` in the run folder: database guard refused a host, `pip install` failed (`setup-N.log`), pytest collected no tests (`--cwd`, `--markers`), or no results were written |
| `qa pytest` cannot create the venv | `--python` must point to a Python 3 interpreter |
| `model-check`: HTTP 401 on the model list | The API key is missing or wrong: check `QA_MODEL_API_KEY` in `config\.env` and the `--env-file` option |
| `model-check`: connection refused or timed out | Wrong address or port, a firewall, or the server is down; the base URL must end with `/v1` |
| `model-check`: tool calling fails | The server was started without tool calling, or the model does not use tools reliably; ask the server owner |
| `model-check`: chat answer is empty | A reasoning model used the token limit for thinking; report it, the limit will be raised |
| Checksum mismatch | The zip was changed or truncated during the copy; copy it again |
