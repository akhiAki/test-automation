# Model qualification suite

Three short tests that decide whether a given model is good enough for the agent
workflows. Re-run the suite every time the AI infrastructure or model changes, and
record the result in the `qualification` block of `config/model-profile.yaml`.

| Test | Prompt | What it checks |
|---|---|---|
| T1 | `prompts/t1-explain-module.md` | Reads a real file with tools, explains it without inventing anything |
| T2 | `prompts/t2-diagnose-failure.md` | Diagnoses a failed E2E test from the error and a page snapshot |
| T3 | `prompts/t3-write-test.md` | Writes a test that follows the rules and the golden example |

Suite version: **1** (bump it when a prompt or fixture changes, so scores stay comparable).

## How to run (manual, from the repository root)

1. Replace `{{TARGET_FILE}}` in `prompts/t1-explain-module.md` with the path of a real source file
   (60 to 220 lines works best). Do not commit that change.
2. For each test, run the agent headless from the repository root, for example with OpenCode:

```
opencode run -m <provider>/<model-id> "Read the file knowledge/qualification/prompts/t2-diagnose-failure.md and follow its instructions exactly. Do not modify any files."
```

3. Note the wall-clock time, then score the answer with `SCORECARD.md`.

A `qa qualify` command will automate this in a later task.
