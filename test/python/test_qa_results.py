'''Tests of the QA results plugin. They use only the standard library (no pytest needed):

    python -m unittest discover -s test/python
'''
import json
import os
import sys
import tempfile
import types
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'python'))
import qa_results as plugin  # noqa: E402


class FakeReport:
    def __init__(self, nodeid, when, outcome, duration=0.01, lineno=3, text='', wasxfail=None):
        self.nodeid = nodeid
        self.when = when
        self.outcome = outcome
        self.duration = duration
        self.location = ('tests/test_a.py', lineno, 'test_x')
        self.longreprtext = text
        self.longrepr = text
        if wasxfail is not None:
            self.wasxfail = wasxfail

    passed = property(lambda self: self.outcome == 'passed')
    failed = property(lambda self: self.outcome == 'failed')
    skipped = property(lambda self: self.outcome == 'skipped')


def fake_session(worker=False):
    config = types.SimpleNamespace()
    if worker:
        config.workerinput = {}
    return types.SimpleNamespace(config=config)


class PluginTest(unittest.TestCase):
    def setUp(self):
        plugin._tests.clear()
        plugin._errors.clear()
        self.folder = tempfile.TemporaryDirectory()
        self.target = os.path.join(self.folder.name, 'nested', 'results.json')
        os.environ['QA_RESULTS_FILE'] = self.target

    def tearDown(self):
        os.environ.pop('QA_RESULTS_FILE', None)
        self.folder.cleanup()

    def log_triple(self, nodeid, call_outcome, text=''):
        plugin.pytest_runtest_logreport(FakeReport(nodeid, 'setup', 'passed'))
        plugin.pytest_runtest_logreport(FakeReport(nodeid, 'call', call_outcome, text=text))
        plugin.pytest_runtest_logreport(FakeReport(nodeid, 'teardown', 'passed'))

    def test_collects_every_outcome_and_writes_the_file(self):
        session = fake_session()
        plugin.pytest_sessionstart(session)
        self.log_triple('tests/test_a.py::test_ok', 'passed')
        self.log_triple('tests/test_a.py::test_bad', 'failed', text='assert 1 == 2')
        plugin.pytest_runtest_logreport(FakeReport('tests/test_a.py::test_skip', 'setup', 'skipped'))
        plugin.pytest_runtest_logreport(FakeReport('tests/test_a.py::test_xf', 'setup', 'passed'))
        plugin.pytest_runtest_logreport(FakeReport('tests/test_a.py::test_xf', 'call', 'skipped', wasxfail='known'))
        plugin.pytest_runtest_logreport(FakeReport('tests/test_a.py::test_xp', 'call', 'passed', wasxfail=''))
        plugin.pytest_sessionfinish(session, 1)

        with open(self.target, encoding='utf-8') as handle:
            data = json.load(handle)
        by_id = {t['nodeid'].split('::')[-1]: t for t in data['tests']}
        self.assertEqual(data['schema'], 1)
        self.assertEqual(data['runner'], 'pytest')
        self.assertEqual(data['exitStatus'], 1)
        self.assertEqual(by_id['test_ok']['status'], 'passed')
        self.assertEqual(by_id['test_bad']['status'], 'failed')
        self.assertEqual(by_id['test_bad']['error'], 'assert 1 == 2')
        self.assertEqual(by_id['test_skip']['status'], 'skipped')
        self.assertEqual(by_id['test_xf']['status'], 'xfailed')
        self.assertEqual(by_id['test_xp']['status'], 'xpassed')
        self.assertEqual(by_id['test_ok']['line'], 4)
        self.assertGreater(by_id['test_ok']['durationMs'], 0)

    def test_a_failure_in_teardown_marks_the_test_failed(self):
        nodeid = 'tests/test_a.py::test_td'
        plugin.pytest_runtest_logreport(FakeReport(nodeid, 'call', 'passed'))
        plugin.pytest_runtest_logreport(FakeReport(nodeid, 'teardown', 'failed', text='cleanup broke'))
        self.assertEqual(plugin._tests[nodeid]['status'], 'failed')
        self.assertEqual(plugin._tests[nodeid]['error'], 'cleanup broke')

    def test_long_errors_are_clipped(self):
        self.log_triple('tests/test_a.py::test_long', 'failed', text='x' * 10000)
        error = plugin._tests['tests/test_a.py::test_long']['error']
        self.assertTrue(error.endswith('(truncated)'))
        self.assertLess(len(error), 4100)

    def test_collection_errors_are_recorded(self):
        report = FakeReport('tests/test_broken.py', 'collect', 'failed', text='ImportError: nope')
        plugin.pytest_collectreport(report)
        self.assertEqual(len(plugin._errors), 1)
        self.assertIn('ImportError', plugin._errors[0])

    def test_xdist_workers_do_not_write(self):
        plugin.pytest_sessionstart(fake_session(worker=True))
        self.log_triple('tests/test_a.py::test_ok', 'passed')
        plugin.pytest_sessionfinish(fake_session(worker=True), 0)
        self.assertFalse(os.path.exists(self.target))

    def test_nothing_is_written_without_the_environment_variable(self):
        os.environ.pop('QA_RESULTS_FILE')
        plugin.pytest_sessionstart(fake_session())
        plugin.pytest_sessionfinish(fake_session(), 0)
        self.assertFalse(os.path.exists(self.target))


if __name__ == '__main__':
    unittest.main()
