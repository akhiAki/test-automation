'''Unit tests: no database, no network (SAMPLE).'''
import pytest

from tests.qa_plugins.db_guard import check_databases


def test_example_pure_logic():
    '''TODO(model): replace with a test of real business logic that needs no database.'''
    assert sum([1, 2, 3]) == 6


def test_guard_allows_sqlite():
    databases = {'default': {'ENGINE': 'django.db.backends.sqlite3', 'HOST': ''}}
    assert check_databases(databases, allow=set(), deny={'localhost'}) == []


def test_guard_reports_denied_host():
    databases = {'default': {'ENGINE': 'django.db.backends.postgresql', 'HOST': 'staging-db.example.internal'}}
    problems = check_databases(databases, allow=set(), deny={'staging-db.example.internal'})
    assert len(problems) == 1


def test_guard_reports_host_outside_allow_list():
    databases = {'default': {'ENGINE': 'django.db.backends.postgresql', 'HOST': 'other.example.internal'}}
    assert check_databases(databases, allow={'localhost'}, deny=set())


def test_guard_without_rules_allows_everything():
    databases = {'default': {'ENGINE': 'django.db.backends.postgresql', 'HOST': 'any.example.internal'}}
    assert check_databases(databases, allow=set(), deny=set()) == []
