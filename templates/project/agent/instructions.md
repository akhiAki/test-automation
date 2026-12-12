# Agent instructions for this project

These instructions extend the repository-wide `AGENTS.md` of the QA tool. If they conflict, the
stricter rule wins. Replace every `TODO(model)` by reading the repository; ask the owner about every
`TODO(owner)`.

## Scope
- Project: TODO(model) name and one-sentence purpose
- Kind: TODO(model) frontend | backend | fullstack
- Work only inside this project (`repo/` or the current `work/<branch>/`). Never read other projects.

## Where things are
- Test directories: TODO(model)
- Test configuration files (Playwright config, pytest.ini, ...): TODO(model)
- Shared helpers, page objects, fixtures, factories: TODO(model)
- Documentation for this project: `context/` next to this folder

## Commands for this project
- E2E: TODO(model) (for example `yarn playwright test --project=chromium`)
- Backend tests: TODO(model) (for example `pytest -m "not external" -n auto`)
- Type check / lint / format: TODO(model)

## Test conventions
- Follow `context/conventions.md` and the golden examples referenced there.
- Every generated test starts with `// generated-by: <prompt-id>@<version> model:<model-id>`
  (use `#` comments in Python files).
- Prefer extending existing helpers over creating new ones.

## Never
- Read or print `.env` files or tokens.
- Edit application code. Only test code, test data factories and documentation may change.
- Run write operations against staging unless `context/environments.md` and the profile allow it.
- Push, merge, or rewrite history.

## Definition of done for a generated or updated test
- Passes locally three times in a row.
- Type check and lint are clean.
- Does not weaken or delete existing assertions.
- Lists assumptions it made about the UI or the API.
