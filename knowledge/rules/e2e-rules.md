# E2E test rules

> SAMPLE rules. Replace or extend them with your own. Every rule here is also enforced
> or checked automatically where possible (see the banned-pattern gate in Phase 7).

Applies to: Playwright Test (`@playwright/test`), TypeScript, E2E tests against a staging environment.

## Locators
1. Prefer `getByRole`, `getByLabel`, `getByText`, `getByTestId`, in that order.
2. No CSS or XPath selectors unless there is no accessible alternative; explain why in a comment.
3. Never invent labels, text or routes. If unsure, state the assumption explicitly.

## Assertions and waiting
4. Use web-first assertions: `await expect(locator).toBeVisible()`, `toHaveText`, `toHaveCount`, ...
5. Never use `page.waitForTimeout`. Wait for a condition, not for time.
6. Never use `{ force: true }` to make a click pass.

## Structure
7. Each test is independent: it must not rely on another test's state or order.
8. Never commit `test.only` or `test.skip` without a linked issue in a comment.
9. Group actions with `test.step` and give each test a behavior-based title.
10. Use the base URL from the Playwright config (`page.goto('/path')`); never hardcode hosts.
11. No credentials or secrets in test files. Authentication is handled outside the tests.

## Updating existing tests
12. If the application behavior changed, report it; do not silently change the test to match.
13. Keep unrelated tests untouched. Show updated tests as a separate, clearly labeled diff.

## Generated tests
14. Start every generated file with: `// generated-by: <prompt-id>@<version> model:<model-id>`.
15. A generated test is a draft: it must pass type check, lint and repeated runs before human review.
