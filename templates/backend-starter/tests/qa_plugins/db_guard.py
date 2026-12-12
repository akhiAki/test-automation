'''QA database guard (pytest plugin).

Stops the whole run before any test touches a database that is not explicitly allowed.
The QA tool passes the rules through environment variables:

    QA_DB_ALLOW_HOSTS   comma-separated hosts that tests may use (empty = no allow-list)
    QA_DB_DENY_HOSTS    comma-separated hosts that tests must never use

SQLite databases are always allowed. If you set an allow-list, include localhost when you need it.
Exit code 3 means "infrastructure problem" for the QA tool.
'''
import os

import pytest


def _split(name):
    return {h.strip().lower() for h in os.environ.get(name, '').split(',') if h.strip()}


def check_databases(databases, allow, deny):
    '''Return a list of problems found in a Django DATABASES dict.'''
    problems = []
    for alias, db in databases.items():
        engine = str(db.get('ENGINE', ''))
        if 'sqlite' in engine:
            continue
        host = str(db.get('HOST') or 'localhost').strip().lower()
        if host in deny:
            problems.append(f'database {alias!r} uses denied host {host!r}')
        elif allow and host not in allow:
            problems.append(f'database {alias!r} uses host {host!r}, which is not in QA_DB_ALLOW_HOSTS')
    return problems


def pytest_sessionstart(session):
    from django.conf import settings

    problems = check_databases(settings.DATABASES, _split('QA_DB_ALLOW_HOSTS'), _split('QA_DB_DENY_HOSTS'))
    if problems:
        pytest.exit('QA database guard: ' + '; '.join(problems), returncode=3)
