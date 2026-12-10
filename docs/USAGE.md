# Usage

How to build, deliver, install, update and verify the tool. Commands are for PowerShell.

- **Machine A:** has internet; builds releases.
- **Machine B:** isolated network (Windows 10); runs the tool against internal projects.

Only the tool code travels from A to B. Project profiles and context are created on B.

## Requirements on machine B

- Node.js 22.18 or newer (managed with nvm) and Git.
- Yarn for projects that use it; Python 3 for backend projects.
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

Run from `E:\qa-platform`. Nothing here needs installed packages.

| # | Command | Expected |
|---|---|---|
| 1 | `node src/cli.ts version` | prints `0.1.0` |
| 2 | `node src/cli.ts help` | prints the command list |
| 3 | `node --test "test/*.test.ts"` | 17 tests pass |
| 4 | `node src/cli.ts run --project <path-to-an-e2e-project> --dry-run` | prints the command and run folder, executes nothing |
| 5 | `node src/cli.ts run --project <path> --grep "<one test title>"` | creates `runs\<time>\` with `results.json`, `meta.json`, `playwright.log` |
| 6 | `node src/cli.ts report` | writes `report.md` and `report.html` into that run folder |

Open `report.html` and compare the counts with the Playwright output. Report back, for each step,
"ok" or the exact error text. Things to look at in step 5: whether `html-report\` was created (the
environment variable that places it is unverified) and whether non-English test titles work with
`--grep`.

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

## 5. What works today

- `qa run` and `qa report` for a Playwright project (see the root `README.md`).
- Not built yet: `qa doctor`, project profiles, `qa sync`, the command catalog, Allure, GitLab and AI
  features. See `docs/ROADMAP.md`.

## 6. Troubleshooting

| Symptom | Likely cause |
|---|---|
| Script is blocked | Run with `-ExecutionPolicy Bypass` and `Unblock-File` (step 2.4) |
| `qa` fails on a `.ts` file | Node older than 22.18 (`node --version`) |
| `qa run` says exit 3 and no `results.json` | Playwright did not start; read `playwright.log` in the run folder |
| `yarn` not found | Install Yarn in the node version you use (the target project's package manager) |
| Checksum mismatch | The zip was changed or truncated during the copy; copy it again |
