'''Root conftest (SAMPLE): loads the QA database guard for every run.'''

pytest_plugins = ['tests.qa_plugins.db_guard']
