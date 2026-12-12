# Test conventions

> Template. These rules are given to the agent for every task in this project. They extend the
> default rules in the tool (`knowledge/rules/`). Keep each rule checkable.

## Naming and structure
- Test file naming: TODO(model)
- Test title style: TODO(owner) (for example: behaviour in the present tense)
- Grouping and helpers: TODO(model)

## Locators and selectors (frontend)
- Preferred order: TODO(owner) (for example role, label, text, test id)
- Test id attribute: TODO(model)

## Data (backend and E2E)
- Factories or fixtures to use: TODO(model)
- How test data is created and cleaned: TODO(owner)

## Banned patterns
- TODO(owner): anything this team never wants to see (fixed sleeps, force clicks, shared state between tests, ...)

## Golden examples
List two to four approved tests the agent should imitate:
- TODO(owner): path to a good E2E test
- TODO(owner): path to a good API test
