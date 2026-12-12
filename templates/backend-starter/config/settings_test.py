'''Test settings (SAMPLE). Put this file next to the project's settings module and adapt it.

TODO(model): change the import below to the project's real settings module.
The database comes from DATABASE_URL, so the same tests run on any database Django supports.
'''
import os
from urllib.parse import unquote, urlparse

from .settings import *  # noqa: F401,F403

_ENGINES = {
    'postgres': 'django.db.backends.postgresql',
    'postgresql': 'django.db.backends.postgresql',
    'postgis': 'django.contrib.gis.db.backends.postgis',
    'mysql': 'django.db.backends.mysql',
    'sqlite': 'django.db.backends.sqlite3',
}


def _database_from_url(url):
    parsed = urlparse(url)
    engine = _ENGINES.get(parsed.scheme)
    if engine is None:
        raise ValueError(f'Unsupported DATABASE_URL scheme: {parsed.scheme!r}')
    if parsed.scheme == 'sqlite':
        name = unquote(parsed.path.lstrip('/')) or ':memory:'
        return {'ENGINE': engine, 'NAME': name}
    return {
        'ENGINE': engine,
        'NAME': unquote(parsed.path.lstrip('/')),
        'USER': unquote(parsed.username or ''),
        'PASSWORD': unquote(parsed.password or ''),
        'HOST': parsed.hostname or '',
        'PORT': str(parsed.port or ''),
    }


_url = os.environ.get('DATABASE_URL')
if _url:
    DATABASES = {'default': _database_from_url(_url)}
else:
    DATABASES = {'default': {'ENGINE': 'django.db.backends.sqlite3', 'NAME': ':memory:'}}

# Faster and isolated test environment.
DEBUG = False
PASSWORD_HASHERS = ['django.contrib.auth.hashers.MD5PasswordHasher']
EMAIL_BACKEND = 'django.core.mail.backends.locmem.EmailBackend'
CACHES = {'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}}
