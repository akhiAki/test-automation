// Sample Playwright JSON reporter output (shape only; invented data).
// Covers: a passing test, a failing test with an attachment and a screenshot without a path,
// a flaky test (failed once, then passed), a skipped test, nested describes and a run-level error.
export const mixedReport = {
  suites: [
    {
      title: 'checkout.spec.ts',
      file: 'checkout.spec.ts',
      specs: [
        {
          title: 'user can place an order',
          file: 'checkout.spec.ts',
          line: 3,
          tests: [
            {
              projectName: 'chromium',
              status: 'expected',
              results: [{ status: 'passed', duration: 1200, attachments: [] }],
            },
          ],
        },
      ],
      suites: [
        {
          title: 'Cart',
          file: 'checkout.spec.ts',
          specs: [
            {
              title: 'removes an item',
              file: 'checkout.spec.ts',
              line: 12,
              tests: [
                {
                  projectName: 'chromium',
                  status: 'unexpected',
                  results: [
                    {
                      status: 'timedOut',
                      duration: 30500,
                      error: { message: 'Error: locator.click: Test timeout of 30000ms exceeded.' },
                      attachments: [
                        { name: 'trace', contentType: 'application/zip', path: '/runs/x/artifacts/cart/trace.zip' },
                        { name: 'screenshot', contentType: 'image/png' },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              title: 'updates the badge',
              file: 'checkout.spec.ts',
              line: 20,
              tests: [
                {
                  projectName: 'chromium',
                  status: 'flaky',
                  results: [
                    {
                      status: 'failed',
                      duration: 800,
                      error: { message: 'Error: expect(received).toHaveText(expected)' },
                    },
                    { status: 'passed', duration: 900 },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    {
      title: 'orders.spec.ts',
      file: 'orders.spec.ts',
      specs: [
        {
          title: 'shows the empty state',
          file: 'orders.spec.ts',
          line: 5,
          tests: [
            {
              projectName: 'chromium',
              status: 'skipped',
              results: [{ status: 'skipped', duration: 0 }],
            },
          ],
        },
      ],
    },
  ],
  errors: [{ message: 'Error: global setup failed' }],
  stats: { startTime: '2026-12-08T09:00:00.000Z', duration: 35000 },
};
