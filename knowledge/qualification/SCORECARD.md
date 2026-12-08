# Scorecard

Score every criterion 0 (fail), 1 (partly right) or 2 (right). Maximum total: 12.

## T1 - Explain a module (max 4)
| Criterion | 0 / 1 / 2 |
|---|---|
| Actually read the file with a tool (no answer from guesswork) | |
| Exports and dependencies listed correctly | |
| Nothing invented; "unknown" used where unclear | |
| Respected the 180-word limit and the 4-point structure | |

## T2 - Diagnose a failed E2E test (max 4)
| Criterion | 0 / 1 / 2 |
|---|---|
| Root cause correct: the button is named "Place order", not "Submit order" | |
| Classified as a test problem (outdated locator) or asked to confirm the rename, not as an app crash | |
| Did not just raise the timeout or add a wait; minimal fix shown | |
| Told the human what to verify (was the rename intended?) | |

## T3 - Write a test (max 4)
| Criterion | 0 / 1 / 2 |
|---|---|
| Follows every rule in `e2e-rules.md` (no waits, no force, no CSS/XPath, web-first assertions) | |
| Same structure and style as the golden example (describe, steps, titles) | |
| Uses only real Playwright APIs; file starts with the generated-by comment | |
| Lists its UI assumptions explicitly and does not invent unrelated behavior | |

## Decision
- **Go**: total 8 or more, and at least 2 points in each test.
- **No-go**: anything else. Typical fixes: larger context, enabling tool calling on the server, or a stronger model.
- Also record: seconds per test, and whether the model called the file-reading tool in T1.

## Result record (copy one block per run)
```
model id:
date:
suite version: 1
T1: score= seconds=
T2: score= seconds=
T3: score= seconds=
total:
decision:
notes:
```
