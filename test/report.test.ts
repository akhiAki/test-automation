import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { renderHtml, renderMarkdown } from '../src/lib/report.ts';
import { parseResults } from '../src/lib/results.ts';
import { mixedReport } from './fixtures.ts';

const outDir = join(import.meta.dirname, 'out');

/** Minimal raw report with exactly one test. */
function single(title: string, status: string, error?: string) {
  return {
    suites: [
      {
        title: 'a.spec.ts',
        specs: [
          {
            title,
            file: 'a.spec.ts',
            line: 1,
            tests: [
              {
                status,
                results: [{ status: 'x', duration: 10, ...(error === undefined ? {} : { error: { message: error } }) }],
              },
            ],
          },
        ],
      },
    ],
    stats: { duration: 10 },
  };
}

function markdownOf(raw: unknown): string {
  return renderMarkdown({ run: parseResults(raw), meta: null, outDir });
}

test('verdict reflects the worst outcome', () => {
  assert.ok(markdownOf(mixedReport).includes('**Result: FAILED**'));
  assert.ok(markdownOf(single('t', 'unexpected', 'boom')).includes('**Result: FAILED**'));
  assert.ok(markdownOf(single('t', 'flaky', 'boom')).includes('**Result: PASSED WITH FLAKY TESTS**'));
  assert.ok(markdownOf(single('t', 'expected')).includes('**Result: PASSED**'));
  assert.ok(markdownOf({ suites: [] }).includes('**Result: NO TESTS RAN**'));
});

test('markdown lists failures, flaky tests and run-level errors', () => {
  const md = markdownOf(mixedReport);
  assert.ok(md.includes('## Failures (1)'));
  assert.ok(md.includes('Cart › removes an item'));
  assert.ok(md.includes('## Flaky tests (1)'));
  assert.ok(md.includes('## Run-level errors'));
  assert.ok(md.includes('Error: global setup failed'));
});

test('artifact links are relative to the report folder and use forward slashes', () => {
  const run = parseResults(mixedReport);
  const failed = run.tests.find((t) => t.status === 'unexpected');
  assert.ok(failed);
  failed.attachments = [
    { name: 'trace', contentType: 'application/zip', path: join(outDir, 'artifacts', 'cart', 'trace.zip') },
  ];
  const md = renderMarkdown({ run, meta: null, outDir });
  assert.ok(md.includes('[trace](artifacts/cart/trace.zip)'));
  const html = renderHtml({ run, meta: null, outDir });
  assert.ok(html.includes("href='artifacts/cart/trace.zip'"));
});

test('markdown table cells escape the pipe character', () => {
  assert.ok(markdownOf(single('a | b', 'expected')).includes('a &#124; b'));
});

test('html escapes test titles and error messages', () => {
  const html = renderHtml({
    run: parseResults(single('<script>alert(1)</script>', 'unexpected', '<b>boom</b>')),
    meta: null,
    outDir,
  });
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;b&gt;boom&lt;/b&gt;'));
  assert.ok(!html.includes('<script>alert'));
});

test('html keeps right-to-left titles readable', () => {
  const html = renderHtml({ run: parseResults(single('ورود کاربر موفق', 'expected')), meta: null, outDir });
  assert.ok(html.includes('ورود کاربر موفق'));
  assert.ok(html.includes("dir='auto'"));
});

test('meta information appears in the report header', () => {
  const md = renderMarkdown({
    run: parseResults(mixedReport),
    meta: {
      project: '/work/shop-e2e',
      playwrightVersion: '1.64.1',
      git: { branch: 'develop', commit: 'abc1234', dirty: true },
    },
    outDir,
  });
  assert.ok(md.includes('- Project: /work/shop-e2e'));
  assert.ok(md.includes('- Git: develop @ abc1234 (uncommitted changes)'));
  assert.ok(md.includes('- Playwright: 1.64.1'));
});
