'''In-process API tests with DRF's APIClient and the test database (SAMPLE).

The first two tests are skipped until you point ENDPOINT at a real endpoint of the project.
The last one is complete: it shows how to mock an external HTTP service with `responses`.
Note: `responses` only intercepts the `requests` library (not httpx or aiohttp).
'''
import pytest
import requests
import responses

ENDPOINT = '/api/TODO/'  # TODO(model): a real list endpoint of this project


@pytest.mark.skip(reason='TODO(model): set ENDPOINT to a real endpoint, then remove this skip')
@pytest.mark.django_db
def test_list_requires_authentication(api_client):
    response = api_client.get(ENDPOINT)
    assert response.status_code in (401, 403)


@pytest.mark.skip(reason='TODO(model): set ENDPOINT to a real endpoint, then remove this skip')
@pytest.mark.django_db
def test_list_is_available_to_an_authenticated_user(auth_client):
    response = auth_client.get(ENDPOINT)
    assert response.status_code == 200


def fetch_exchange_rate(url):
    '''Stands in for application code that calls an external service.'''
    return requests.get(url, timeout=5).json()['rate']


@responses.activate
def test_external_service_is_mocked_with_responses():
    url = 'https://rates.example.test/usd'
    responses.add(responses.GET, url, json={'rate': 42}, status=200)

    assert fetch_exchange_rate(url) == 42
    assert len(responses.calls) == 1
