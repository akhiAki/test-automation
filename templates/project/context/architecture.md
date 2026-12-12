# Architecture

> Template. Describe what the agent needs to place tests correctly. No secrets, no internal hostnames.

## Main modules
TODO(model): module or app name, responsibility, key files (one line each).

## Data flow
TODO(model): how a request or user action travels through the system.

## External services
TODO(owner): services this project calls (auth provider, map tile server, payment, ...), whether they
are reachable from the test environment, and how tests replace them (stub, mock, real).

## Frontend specifics (if any)
- State management and routing: TODO(model)
- UI library and theme: TODO(model)
- Maps (library, how the map instance can be reached from tests): TODO(model)

## Backend specifics (if any)
- Django apps, REST endpoints and serializers: TODO(model)
- Authentication and permissions: TODO(owner)
- Background jobs, signals, management commands: TODO(model)
