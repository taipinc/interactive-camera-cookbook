import { test, expect } from '@playwright/test';

test('the app loads', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/');
  await expect(page).toHaveTitle('Interactive Camera Cookbook');
  await expect(page.getByRole('heading', { name: 'Interactive Camera Cookbook' })).toBeVisible();
  expect(errors).toEqual([]);
});
