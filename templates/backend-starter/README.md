# Backend starter

A ready-made test setup for Django + Django REST framework projects, built from the owner's toolset:
`pytest`, `pytest-django`, `pytest-xdist`, `pytest-cov`, `factory_boy`, `responses`, `requests`
(`djangorestframework` is the project's own dependency) plus `allure-pytest` for reporting.

The tests live **inside the project repository**. The QA tool creates them on a local workflow branch
(`work/`), and you bring them into the project with a merge request.

## Contents

| File | Goes to (in the project repository) | Purpose |
|---|---|---|
| `pytest.ini` | backend root (next to `manage.py`) | Markers, settings module, strict markers |
| `.coveragerc` | backend root | Branch coverage, sensible omissions |
| `conftest.py` | backend root | Loads the database guard plugin |
| `config/settings_test.py` | next to the project's settings | Test settings; database from `DATABASE_URL` |
| `tests/conftest.py` | `tests/` | Fixtures, automatic markers by folder |
| `tests/qa_plugins/db_guard.py` | `tests/qa_plugins/` | Stops runs on a database that is not allowed |
| `tests/factories/users.py` | `tests/factories/` | Example `factory_boy` factory |
| `tests/unit/`, `tests/api/`, `tests/external/` | `tests/` | One example per test style |
| `requirements-qa.txt` | stays in the QA tool | QA packages, installed into the project's `.venv` |

Adapt names to the project: the settings module path in `pytest.ini` and `settings_test.py`, and the
endpoints in the examples. Examples that need a real endpoint are skipped until you do; the `responses`
example and the database guard tests run as they are.

## Three styles of test

1. **unit** (`tests/unit/`): pure logic, no database or network.
2. **api** (`tests/api/`): in-process with `APIClient` and the test database; mock outgoing HTTP with
   `responses` (it intercepts only the `requests` library, not httpx or aiohttp).
3. **external** (`tests/external/`): `requests` against a running server such as staging. Read-only by
   default. Tests that change data carry the `write` marker, use the `allow_writes` fixture and clean up.

Markers are applied automatically from the folder name.

## Environment variables passed by the QA tool

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | Test database URL (any database Django supports; `sqlite:///:memory:` is fine) |
| `DJANGO_SETTINGS_MODULE` | Settings module for tests |
| `QA_DB_ALLOW_HOSTS`, `QA_DB_DENY_HOSTS` | Database host rules enforced by the guard |
| `QA_EXTERNAL_BASE_URL` | Base URL of the server for external tests |
| `QA_ALLOW_WRITES` | `1` when external tests may change data |

The values come from the project's `.env` through the `*_env` names in `project.yaml`.

## Running by hand

```
pytest -m 'not external' -n auto --cov --cov-report=term-missing
pytest -m external
```

With `-n auto`, pytest-django creates one test database per worker, so the database user needs the
right to create and drop databases (not needed for in-memory SQLite). Features specific to one
database (for example PostGIS) must be tested against that database.

## Install the QA packages

In the project's virtual environment (created by the tool in `projects/<name>/.venv`):

```
pip install -r requirements-qa.txt
pip freeze > requirements-qa.lock.txt
```

Keep the lock file so that later runs use the same versions.

## Status

A template: not yet run against a real Django project. The first adoption will show what needs to be
adjusted.
