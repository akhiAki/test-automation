import type { Counts, ParsedRun, ParsedTest, TestStatus } from './results.ts';

// Normalized results written by python/qa_results.py (schema 1).
interface QaTest {
  nodeid?: string;
  file?: string;
  line?: number;
  status?: string;
  durationMs?: number;
  error?: string | null;
}
interface QaResults {
  schema?: number;
  runner?: string;
  startedAt?: string;
  durationMs?: number;
  tests?: QaTest[];
  errors?: string[];
}

export function isQaResults(json: unknown): boolean {
  if (typeof json !== 'object' || json === null) return false;
  const raw = json as QaResults;
  return raw.schema === 1 && typeof raw.runner === 'string';
}

function statusOf(status: string | undefined): TestStatus {
  if (status === 'passed' || status === 'xfailed' || status === 'xpassed') return 'expected';
  if (status === 'failed') return 'unexpected';
  return 'skipped';
}

export function parseQaResults(json: unknown): ParsedRun {
  const raw = (json ?? {}) as QaResults;
  const runner = raw.runner ?? '';
  const tests: ParsedTest[] = (raw.tests ?? []).map((t) => {
    const nodeid = t.nodeid ?? '';
    const parts = nodeid.split('::');
    const title = parts.length > 1 ? parts.slice(1).join(' \u203a ') : nodeid;
    const status = statusOf(t.status);
    return {
      title,
      file: t.file ?? parts[0] ?? '',
      line: t.line ?? 0,
      project: runner,
      status,
      durationMs: t.durationMs ?? 0,
      attempts: 1,
      error: status === 'unexpected' ? (t.error ?? null) : null,
      attachments: [],
    };
  });

  const count = (status: TestStatus): number => tests.filter((t) => t.status === status).length;
  const counts: Counts = {
    total: tests.length,
    passed: count('expected'),
    failed: count('unexpected'),
    flaky: 0,
    skipped: count('skipped'),
  };
  return {
    tests,
    counts,
    durationMs: raw.durationMs ?? tests.reduce((sum, t) => sum + t.durationMs, 0),
    startedAt: raw.startedAt ?? null,
    globalErrors: raw.errors ?? [],
  };
}
