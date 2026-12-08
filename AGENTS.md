# AGENTS.md

Instructions for AI coding agents working in this repository or on a project it manages.
Keep answers short. Prefer small, reviewable changes.

## Purpose
Offline-first QA automation: run Playwright (E2E-first) tests, analyze failures, propose or
update tests, summarize code, run offline security scans. A human reviews everything.

## Read in this order (stop when you have enough)
1. `AGENTS.md` (this file)
2. `knowledge/rules/e2e-rules.md`
3. `knowledge/golden/` (style reference for tests)
4. `knowledge/docs/INDEX.md` when it exists: pick only the pages you need
5. Project context in `knowledge/projects/<project>/` when it exists
6. Only then the source files the task actually involves

Do not rely on memory for Playwright 1.64, Material UI, React 19 or Django APIs. Look them up
in `knowledge/docs/`. If a fact is not there, say "unknown" instead of guessing.

## Commands allowed in target projects
Use Yarn, never npm.
- `yarn playwright test` (with a reporter option when asked)
- `yarn tsc --noEmit`
- `yarn oxlint .` and `yarn oxfmt --check .`
- read-only git: `git status`, `git diff`, `git log`, `git show`

Anything else (installs, network calls, deleting files, changing configs) needs explicit approval.

## Boundaries (never do these)
- Never read, print or copy `.env*`, `config/model-profile.yaml`, tokens, keys or credentials.
- Never put secrets, hosts or credentials in generated files.
- Never push, merge, force-push, rebase shared branches or delete branches.
- Never edit outside the working branch or worktree you were given.
- Never contact the internet. Allowed endpoints: the model server, the company GitLab and the staging app from the project config.
- Never change an existing test only to make it pass. If application behavior changed, report it.

## Writing or updating tests
- Follow `knowledge/rules/e2e-rules.md` and mimic `knowledge/golden/`.
- Start generated files with `// generated-by: <prompt-id>@<version> model:<model-id>`.
- Show updated existing tests as a separate diff from new tests.
- List the assumptions you made about the UI (labels, routes, data) at the end.
- A generated test is a draft. It must pass type check, lint and repeated runs before review.

## Failure analysis: required answer format (max 150 words)
1. Root cause, one sentence, plus confidence (low / medium / high)
2. Application bug or test problem, and why
3. Minimal fix (changed lines only)
4. What a human should verify before accepting it

## Token economy
- Read summaries and the docs index before raw source files.
- Open only the files the task needs. Do not scan the whole repository.
- Work on one file or one failing test at a time.
- Reuse cached summaries in `docs/ai/` when they exist and the file hash is unchanged.

## When unsure
Say what you do not know and what you would check. Do not invent labels, routes, APIs or file contents.
