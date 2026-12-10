export type TestStatus = 'expected' | 'unexpected' | 'flaky' | 'skipped';

export interface Attachment {
  name: string;
  contentType: string;
  path: string;
}

export interface ParsedTest {
  title: string;
  file: string;
  line: number;
  project: string;
  status: TestStatus;
  durationMs: number;
  attempts: number;
  error: string | null;
  attachments: Attachment[];
}

export interface Counts {
  total: number;
  passed: number;
  failed: number;
  flaky: number;
  skipped: number;
}

export interface ParsedRun {
  tests: ParsedTest[];
  counts: Counts;
  durationMs: number;
  startedAt: string | null;
  globalErrors: string[];
}

// Loose shapes of Playwright's JSON reporter output (only the parts we read).
interface RawError {
  message?: string;
  value?: string;
}
interface RawAttachment {
  name?: string;
  contentType?: string;
  path?: string;
}
interface RawResult {
  status?: string;
  duration?: number;
  error?: RawError;
  errors?: RawError[];
  attachments?: RawAttachment[];
}
interface RawTest {
  projectName?: string;
  status?: string;
  results?: RawResult[];
}
interface RawSpec {
  title?: string;
  file?: string;
  line?: number;
  tests?: RawTest[];
}
interface RawSuite {
  title?: string;
  file?: string;
  specs?: RawSpec[];
  suites?: RawSuite[];
}
interface RawReport {
  suites?: RawSuite[];
  errors?: RawError[];
  stats?: { startTime?: string; duration?: number };
}

/** Remove terminal color codes (ESC [ ... letter) that Playwright puts in error messages. */
export function stripAnsi(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 27 && text[i + 1] === '[') {
      i += 2;
      while (i < text.length && !/[A-Za-z]/.test(text[i] ?? '')) i++;
      continue;
    }
    out += text[i];
  }
  return out;
}

function clip(text: string, max = 2000): string {
  return text.length > max ? `${text.slice(0, max)}\n... (truncated)` : text;
}

function normalizeStatus(status: string | undefined): TestStatus {
  if (status === 'expected' || status === 'unexpected' || status === 'flaky') return status;
  return 'skipped';
}

function lastError(results: RawResult[]): string | null {
  for (let i = results.length - 1; i >= 0; i--) {
    const result = results[i];
    if (result === undefined) continue;
    const error = result.error ?? result.errors?.[0];
    const text = error?.message ?? error?.value;
    if (text !== undefined && text !== '') return clip(stripAnsi(text));
  }
  return null;
}

export function parseResults(json: unknown): ParsedRun {
  const raw = (json ?? {}) as RawReport;
  const tests: ParsedTest[] = [];

  const visit = (suite: RawSuite, path: string[], isFile: boolean): void => {
    const here = isFile ? path : [...path, suite.title ?? ''];
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        const results = test.results ?? [];
        const status = normalizeStatus(test.status);
        tests.push({
          title: [...here, spec.title ?? ''].filter((part) => part !== '').join(' \u203a '),
          file: spec.file ?? suite.file ?? '',
          line: spec.line ?? 0,
          project: test.projectName ?? '',
          status,
          durationMs: results.reduce((sum, r) => sum + (r.duration ?? 0), 0),
          attempts: results.length,
          error: status === 'unexpected' || status === 'flaky' ? lastError(results) : null,
          attachments: results.flatMap((r) =>
            (r.attachments ?? [])
              .filter((a) => a.path !== undefined && a.path !== '')
              .map((a) => ({
                name: a.name ?? 'attachment',
                contentType: a.contentType ?? '',
                path: a.path ?? '',
              })),
          ),
        });
      }
    }
    for (const child of suite.suites ?? []) visit(child, here, false);
  };
  for (const suite of raw.suites ?? []) visit(suite, [], true);

  const count = (status: TestStatus): number => tests.filter((t) => t.status === status).length;
  const counts: Counts = {
    total: tests.length,
    passed: count('expected'),
    failed: count('unexpected'),
    flaky: count('flaky'),
    skipped: count('skipped'),
  };

  return {
    tests,
    counts,
    durationMs: raw.stats?.duration ?? tests.reduce((sum, t) => sum + t.durationMs, 0),
    startedAt: raw.stats?.startTime ?? null,
    globalErrors: (raw.errors ?? [])
      .map((e) => e.message ?? e.value ?? '')
      .filter((m) => m !== '')
      .map((m) => clip(stripAnsi(m))),
  };
}
