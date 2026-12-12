'''External API tests: call a RUNNING server with `requests` (SAMPLE).

Read-only by default. A test that changes data must carry the `write` marker, take the
`allow_writes` fixture, and clean up everything it created. The QA tool runs these tests only when
the project profile provides a base URL, and only runs `write` tests when allow_writes is true.
'''
import pytest
import requests

TIMEOUT_SECONDS = 15
PATH = '/api/TODO/'  # TODO(model): a real read-only endpoint


@pytest.mark.skip(reason='TODO(model): set PATH to a real read-only endpoint, then remove this skip')
def test_endpoint_is_reachable(external_base_url):
    response = requests.get(external_base_url + PATH, timeout=TIMEOUT_SECONDS)
    assert response.status_code == 200


@pytest.mark.write
@pytest.mark.skip(reason='TODO(model): adapt to a real create endpoint, then remove this skip')
def test_create_and_remove_a_record(external_base_url, allow_writes):
    created = requests.post(external_base_url + PATH, json={'name': 'qa-temp'}, timeout=TIMEOUT_SECONDS)
    try:
        assert created.status_code == 201
    finally:
        if created.ok:
            requests.delete(f'{external_base_url}{PATH}{created.json()["id"]}/', timeout=TIMEOUT_SECONDS)
