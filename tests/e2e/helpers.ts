import { expect, type Page } from '@playwright/test';

/** The app's test hook (window.__cookbook). */
export const hook = (page: Page, fn: string) =>
  page.evaluate(`(() => { const c = window.__cookbook; ${fn} })()`);

export async function openApp(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/');
  await expect(page.getByTestId('preview').locator('canvas').first()).toBeVisible();
  await expect.poll(() => hook(page, 'return Boolean(c && c.engine);')).toBe(true);
  return errors;
}

export async function webGLAvailable(page: Page): Promise<boolean> {
  return (await hook(page, 'return c.engine.shaderAvailable();')) as boolean;
}

export const card = (page: Page, id: string) => page.locator(`[data-block="${id}"]`);

export async function addBlock(page: Page, column: string, name: string) {
  await page.getByRole('button', { name: `Add to ${column}` }).click();
  await page.getByRole('menuitem', { name: new RegExp(`^${name}`) }).click();
}

export const panel = (page: Page) => page.getByRole('complementary', { name: 'Properties' });

export async function generatedCode(page: Page): Promise<string> {
  const toggle = page.getByRole('button', { name: /code/ });
  if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click();
  return (await page.getByTestId('code').textContent()) ?? '';
}
