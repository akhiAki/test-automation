'''Shared fixtures (SAMPLE). Environment variables set by the QA tool:

    QA_EXTERNAL_BASE_URL   base URL of the running server for external tests
    QA_ALLOW_WRITES        1 when external tests may change data
'''
import os

import pytest
from rest_framework.test import APIClient


def pytest_collection_modifyitems(items):
    '''Mark tests by folder, so that markers cannot be forgotten.'''
    for item in items:
        parts = item.path.parts
        if 'external' in parts:
            item.add_marker(pytest.mark.external)
        elif 'api' in parts:
            item.add_marker(pytest.mark.api)
        elif 'unit' in parts:
            item.add_marker(pytest.mark.unit)


@pytest.fixture
def api_client():
    return APIClient()


@pytest.fixture
def user(db):
    from tests.factories.users import UserFactory

    return UserFactory()


@pytest.fixture
def auth_client(api_client, user):
    api_client.force_authenticate(user=user)
    return api_client


@pytest.fixture(scope='session')
def external_base_url():
    url = os.environ.get('QA_EXTERNAL_BASE_URL', '').rstrip('/')
    if not url:
        pytest.skip('QA_EXTERNAL_BASE_URL is not set')
    return url


@pytest.fixture
def allow_writes():
    if os.environ.get('QA_ALLOW_WRITES') != '1':
        pytest.skip('This test changes data; set QA_ALLOW_WRITES=1 to run it')
