// SAMPLE golden example - replace with one of your own real, approved tests.
// It shows the expected style: web-first assertions, role-based locators, test.step,
// behavior-based titles, no waits, no hardcoded hosts.
import { test, expect } from '@playwright/test';

test.describe('Orders list', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/orders');
  });

  test('shows the empty state when there are no orders', async ({ page }) => {
    await test.step('open the list', async () => {
      await expect(page.getByRole('heading', { name: 'Orders' })).toBeVisible();
    });
    await test.step('verify the empty state', async () => {
      await expect(page.getByText('No orders yet')).toBeVisible();
    });
  });

  test('filters orders by status', async ({ page }) => {
    await page.getByLabel('Status').selectOption('shipped');
    await expect(page.getByRole('row', { name: /shipped/i })).toHaveCount(3);
  });
});
