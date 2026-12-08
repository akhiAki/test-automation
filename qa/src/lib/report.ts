import { relative, sep } from 'node:path';
import type { ParsedRun, ParsedTest } from './results.ts';

export interface RunMeta {
  startedAt?: string;
  project?: string;
  node?: string;
  playwrightVersion?: string | null;
  timedOut?: boolean;
  git?: { branch: string | null; commit: string | null; dirty: boolean };
}

export interface ReportInput {
  run: ParsedRun;
  meta: RunMeta | null;
  outDir: string;
}

function fmt(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} s`;
  return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
}

function verdict(run: ParsedRun): string {
  if (run.counts.total === 0) return 'NO TESTS RAN';
  if (run.counts.failed > 0) return 'FAILED';
  if (run.counts.flaky > 0) return 'PASSED WITH FLAKY TESTS';
  return 'PASSED';
}

function link(outDir: string, target: string): string {
  return relative(outDir, target).split(sep).join('/');
}

function metaPairs(meta: RunMeta | null, run: ParsedRun): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  if (meta?.project) pairs.push(['Project', meta.project]);
  if (meta?.git?.branch) {
    const commit = meta.git.commit ? ` @ ${meta.git.commit}` : '';
    pairs.push(['Git', `${meta.git.branch}${commit}${meta.git.dirty ? ' (uncommitted changes)' : ''}`]);
  }
  if (meta?.playwrightVersion) pairs.push(['Playwright', meta.playwrightVersion]);
  if (meta?.node) pairs.push(['Node', meta.node]);
  const started = run.startedAt ?? meta?.startedAt;
  if (started) pairs.push(['Started', started]);
  if (meta?.timedOut) pairs.push(['Warning', 'the run was stopped by the time limit']);
  return pairs;
}

function slowest(run: ParsedRun): ParsedTest[] {
  return run.tests
    .filter((t) => t.status !== 'skipped')
    .sort((a, b) => b.durationMs - a.durationMs)
    .slice(0, 10);
}

const TRACE_HINT =
  'Open a trace with: yarn playwright show-trace <path-to-trace.zip> (inside the target project).';

export function renderMarkdown(input: ReportInput): string {
  const { run, meta, outDir } = input;
  const c = run.counts;
  const out: string[] = [];
  const cell = (text: string): string => text.replaceAll('|', '&#124;');

  out.push('# QA run report', '', `**Result: ${verdict(run)}**`, '');
  out.push('| Passed | Failed | Flaky | Skipped | Total | Duration |', '|---|---|---|---|---|---|');
  out.push(`| ${c.passed} | ${c.failed} | ${c.flaky} | ${c.skipped} | ${c.total} | ${fmt(run.durationMs)} |`, '');
  for (const [key, value] of metaPairs(meta, run)) out.push(`- ${key}: ${value}`);
  out.push('');

  if (run.globalErrors.length > 0) {
    out.push('## Run-level errors', '');
    for (const message of run.globalErrors) out.push('```text', message.replaceAll('```', "'''"), '```', '');
  }

  const failed = run.tests.filter((t) => t.status === 'unexpected');
  out.push(`## Failures (${failed.length})`, '');
  if (failed.length === 0) out.push('None.', '');
  failed.forEach((t, i) => {
    out.push(`### ${i + 1}. ${t.title}`, '');
    out.push(`- Location: \`${t.file}:${t.line}\`${t.project ? ` | project: ${t.project}` : ''}`);
    out.push(`- Duration: ${fmt(t.durationMs)} | attempts: ${t.attempts}`);
    for (const a of t.attachments) out.push(`- Artifact: [${a.name}](${link(outDir, a.path)})`);
    out.push('');
    if (t.error) out.push('```text', t.error.replaceAll('```', "'''"), '```', '');
  });

  const flaky = run.tests.filter((t) => t.status === 'flaky');
  out.push(`## Flaky tests (${flaky.length})`, '');
  if (flaky.length === 0) out.push('None.', '');
  for (const t of flaky) out.push(`- ${t.title} (\`${t.file}:${t.line}\`, ${t.attempts} attempts)`);
  if (flaky.length > 0) out.push('');

  out.push('## Slowest tests', '', '| Test | Duration | Status |', '|---|---|---|');
  for (const t of slowest(run)) out.push(`| ${cell(t.title)} | ${fmt(t.durationMs)} | ${t.status} |`);
  out.push('', `_${TRACE_HINT}_`, '');
  return out.join('\n');
}

function esc(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll("'", '&#39;');
}

const CSS = `
:root{--bg:#fff;--fg:#1b1f24;--muted:#59636e;--card:#f6f8fa;--bd:#d1d9e0;--ok:#1a7f37;--bad:#cf222e;--warn:#9a6700}
@media (prefers-color-scheme:dark){:root{--bg:#0d1117;--fg:#e6edf3;--muted:#8b949e;--card:#161b22;--bd:#30363d;--ok:#3fb950;--bad:#f85149;--warn:#d29922}}
body{font:15px/1.5 system-ui,Segoe UI,Arial,sans-serif;background:var(--bg);color:var(--fg);margin:0 auto;padding:24px;max-width:960px}
h1{margin:0 0 8px}h2{margin-top:32px;border-bottom:1px solid var(--bd);padding-bottom:4px}
.verdict{font-size:20px;font-weight:700}.ok{color:var(--ok)}.bad{color:var(--bad)}.warn{color:var(--warn)}
.cards{display:flex;flex-wrap:wrap;gap:12px;margin:16px 0}
.card{background:var(--card);border:1px solid var(--bd);border-radius:8px;padding:10px 16px;min-width:90px}
.card b{display:block;font-size:22px}.muted{color:var(--muted)}
details{background:var(--card);border:1px solid var(--bd);border-radius:8px;margin:10px 0;padding:8px 14px}
summary{cursor:pointer;font-weight:600}
pre{background:var(--bg);border:1px solid var(--bd);border-radius:6px;padding:10px;overflow:auto;white-space:pre-wrap}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid var(--bd);padding:6px 8px;text-align:start}
a{color:inherit}code{font-size:13px}
`;

export function renderHtml(input: ReportInput): string {
  const { run, meta, outDir } = input;
  const c = run.counts;
  const v = verdict(run);
  const vClass = v === 'PASSED' ? 'ok' : v === 'FAILED' || v === 'NO TESTS RAN' ? 'bad' : 'warn';
  const h: string[] = [];

  h.push("<!doctype html><html lang='en'><head><meta charset='utf-8'>");
  h.push("<meta name='viewport' content='width=device-width,initial-scale=1'>");
  h.push(`<title>QA run report - ${esc(v)}</title><style>${CSS}</style></head><body>`);
  h.push(`<h1>QA run report</h1><div class='verdict ${vClass}'>${esc(v)}</div>`);
  h.push("<div class='cards'>");
  const card = (label: string, value: string): string => `<div class='card'><b>${esc(value)}</b>${esc(label)}</div>`;
  h.push(card('Passed', String(c.passed)), card('Failed', String(c.failed)), card('Flaky', String(c.flaky)));
  h.push(card('Skipped', String(c.skipped)), card('Total', String(c.total)), card('Duration', fmt(run.durationMs)));
  h.push('</div>');
  for (const [key, value] of metaPairs(meta, run)) h.push(`<div class='muted'>${esc(key)}: ${esc(value)}</div>`);

  if (run.globalErrors.length > 0) {
    h.push('<h2>Run-level errors</h2>');
    for (const message of run.globalErrors) h.push(`<pre dir='auto'>${esc(message)}</pre>`);
  }

  const failed = run.tests.filter((t) => t.status === 'unexpected');
  h.push(`<h2>Failures (${failed.length})</h2>`);
  if (failed.length === 0) h.push("<p class='muted'>None.</p>");
  for (const t of failed) {
    h.push(`<details open><summary dir='auto'>${esc(t.title)}</summary>`);
    h.push(`<div class='muted'><code>${esc(t.file)}:${t.line}</code>${t.project ? ` | project: ${esc(t.project)}` : ''} | ${fmt(t.durationMs)} | attempts: ${t.attempts}</div>`);
    if (t.error) h.push(`<pre dir='auto'>${esc(t.error)}</pre>`);
    for (const a of t.attachments) h.push(`<div><a href='${esc(link(outDir, a.path))}'>${esc(a.name)}</a></div>`);
    h.push('</details>');
  }

  const flaky = run.tests.filter((t) => t.status === 'flaky');
  h.push(`<h2>Flaky tests (${flaky.length})</h2>`);
  if (flaky.length === 0) h.push("<p class='muted'>None.</p>");
  for (const t of flaky) h.push(`<div dir='auto'>${esc(t.title)} <span class='muted'>(<code>${esc(t.file)}:${t.line}</code>, ${t.attempts} attempts)</span></div>`);

  h.push('<h2>Slowest tests</h2><table><tr><th>Test</th><th>Duration</th><th>Status</th></tr>');
  for (const t of slowest(run)) h.push(`<tr><td dir='auto'>${esc(t.title)}</td><td>${fmt(t.durationMs)}</td><td>${esc(t.status)}</td></tr>`);
  h.push(`</table><p class='muted'>${esc(TRACE_HINT)}</p></body></html>`);
  return h.join('\n');
}
