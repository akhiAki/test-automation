# test-automation

Automated testing for web applications, built around [Playwright](https://playwright.dev/) with TypeScript.

## Scope

- End-to-end (E2E) tests running against a configurable base URL
- Component tests for UI components
- Test results that are easy to review (HTML report)

## Requirements

- [Node.js](https://nodejs.org/) (LTS)
- [Yarn](https://yarnpkg.com/)

## Getting started

```bash
# Install dependencies
yarn install

# Install Playwright browsers
yarn playwright install
```

Create a `.env` file in the project root and set the target environment:

```env
BASE_URL=https://your-app.example.com
```

> Never commit `.env` or any credentials to the repository.

## Running tests

```bash
# Run all tests
yarn playwright test

# Run a single file
yarn playwright test path/to/file.spec.ts

# Run in headed mode
yarn playwright test --headed

# Open the HTML report
yarn playwright show-report
```

## Conventions

- Test files use the `*.spec.ts` suffix.
- Keep tests independent: each test sets up its own state.
- Prefer role- and label-based locators over CSS selectors.
- Review new or updated tests before merging.

## License

Released under the terms of the [LICENSE](./LICENSE) file.
