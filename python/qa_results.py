'''QA results plugin for pytest.

Writes a normalized results file (schema 1) at the end of a run. The QA tool loads it with
`-p qa_results` and a PYTHONPATH that points at this folder, so nothing is installed in the project.

Environment: QA_RESULTS_FILE is the path of the JSON file to write (the plugin does nothing without it).
Works with pytest-xdist: only the controlling process writes the file.
'''
import datetime
import json
import os
import time

MAX_ERROR_CHARS = 4000

_tests = {}
_errors = []
_started = {'at': None, 'clock': None}


def _clip(text):
    text = text or ''
    if len(text) <= MAX_ERROR_CHARS:
        return text
    return text[:MAX_ERROR_CHARS] + '\n... (truncated)'


def _report_text(report):
    return getattr(report, 'longreprtext', '') or str(report.longrepr)


def pytest_sessionstart(session):
    _started['at'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    _started['clock'] = time.monotonic()


def pytest_collectreport(report):
    if report.failed:
        _errors.append(_clip('%s: %s' % (report.nodeid, _report_text(report))))


def pytest_runtest_logreport(report):
    path, lineno, _domain = report.location
    entry = _tests.setdefault(
        report.nodeid,
        {
            'nodeid': report.nodeid,
            'file': path,
            'line': (lineno + 1) if lineno is not None else 0,
            'status': 'passed',
            'durationMs': 0.0,
            'error': None,
        },
    )
    entry['durationMs'] += (report.duration or 0.0) * 1000.0

    if hasattr(report, 'wasxfail'):
        if report.skipped:
            entry['status'] = 'xfailed'
        elif report.passed and report.when == 'call':
            entry['status'] = 'xpassed'
        return
    if report.failed:
        entry['status'] = 'failed'
        if entry['error'] is None:
            entry['error'] = _clip(_report_text(report))
    elif report.skipped and entry['status'] != 'failed':
        entry['status'] = 'skipped'


def pytest_sessionfinish(session, exitstatus):
    if hasattr(session.config, 'workerinput'):
        return  # pytest-xdist worker: the controller writes the file
    target = os.environ.get('QA_RESULTS_FILE')
    if not target:
        return
    clock = _started['clock']
    data = {
        'schema': 1,
        'runner': 'pytest',
        'startedAt': _started['at'],
        'durationMs': round((time.monotonic() - clock) * 1000) if clock else 0,
        'exitStatus': int(exitstatus),
        'tests': sorted(_tests.values(), key=lambda t: t['nodeid']),
        'errors': list(_errors),
    }
    folder = os.path.dirname(target)
    if folder:
        os.makedirs(folder, exist_ok=True)
    with open(target, 'w', encoding='utf-8') as handle:
        json.dump(data, handle, indent=2)
