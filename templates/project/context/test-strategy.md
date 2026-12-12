# Test strategy

> Template. Describes what is tested, at which layer, and what is deliberately not tested.

## Layers in use
| Layer | Tool | Where | Run command |
|---|---|---|---|
| E2E | TODO(model) | TODO(model) | TODO(model) |
| Component | TODO(model) | TODO(model) | TODO(model) |
| Backend in-process (unit, API) | TODO(model) | TODO(model) | TODO(model) |
| Backend external API | TODO(model) | TODO(model) | TODO(model) |

## Critical user journeys (highest priority)
TODO(owner): the five to ten flows that must never break (for example: sign in, create an order, ...).

## Smoke subset
TODO(owner): which tests form the fast daily check, and how they are marked.

## Not covered yet
TODO(owner): known gaps.

## Quality gates
- Generated tests must pass three consecutive runs, type check and lint.
- Flaky tests are quarantined with a linked issue, never silently skipped.
