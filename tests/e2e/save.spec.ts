import { test, expect, type Page } from '@playwright/test';
import { addBlock, hook, openApp } from './helpers.ts';

// Stage 8: saving to the cloud (here: the same handler on the preview server, with an
// in-memory store; expiry is tested in src/save/api.test.ts with a short expiry setting).

const graph = (page: Page) => hook(page, 'return c.getGraph();');

async function save(page: Page) {
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Save' });
  await expect(dialog.getByTestId('save-code')).toHaveText(/^[2-9a-km-np-z]{7}$/);
  const code = (await dialog.getByTestId('save-code').textContent())!;
  return { dialog, code };
}

test('Save shows the code, link, QR code and expiry date; the link opens the setup', async ({
  page,
  context,
  baseURL,
}) => {
  await openApp(page);
  await addBlock(page, 'Modifiers', 'Blur');
  const original = await graph(page);
  const { dialog, code } = await save(page);
  const link = `${baseURL}/s/${code}`;
  await expect(dialog.getByRole('link')).toHaveAttribute('href', link);
  await expect(dialog.getByRole('img', { name: `QR code for ${link}` })).toBeVisible();
  // Kept for 30 days.
  const expires = new Date((await dialog.locator('time').getAttribute('datetime'))!);
  const days = (expires.getTime() - Date.now()) / 86_400_000;
  expect(days).toBeGreaterThan(29.9);
  expect(days).toBeLessThan(30.1);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toHaveCount(0);

  // On a laptop the link opens the editor with the setup loaded.
  const other = await context.newPage();
  await other.goto(link);
  await other.waitForFunction(() => (window as any).__cookbook);
  await expect.poll(() => graph(other)).toEqual(original);
  await expect(other.getByRole('region', { name: 'Modifiers' })).toBeVisible();
  await expect(other.locator('.notice')).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a save link opens in Play view', async ({ page, baseURL }) => {
    const code = await page.request
      .post(`${baseURL}/api/saves`, {
        data: {
          schemaVersion: 1,
          settings: { workingWidth: 160, workingHeight: 120 },
          blocks: [
            { id: 'webcam1', type: 'webcam', label: 'webcam1', settings: { camera: 'front' } },
            { id: 'invert1', type: 'invert', label: 'invert1' },
            { id: 'results', type: 'results', label: 'results' },
          ],
          cables: [
            { from: { block: 'webcam1', port: 'image' }, to: { block: 'invert1', port: 'image' } },
            { from: { block: 'invert1', port: 'image' }, to: { block: 'results', port: 'image' } },
          ],
        },
      })
      .then(async (r) => ((await r.json()) as { code: string }).code);
    await page.goto(`/s/${code}`);
    await expect(page.getByRole('button', { name: 'See the board' })).toBeVisible();
    await expect
      .poll(() => hook(page, 'return c.getGraph().blocks.map((b) => b.id);'))
      .toEqual(['webcam1', 'invert1', 'results']);
    // Its own camera choice is kept (phones only default to the back camera when unset).
    expect(await hook(page, 'return c.getGraph().blocks[0].settings.camera;')).toBe('front');
  });
});

test('a link to a save that does not exist says so', async ({ page }) => {
  await page.goto('/s/k7f2q9m');
  await expect(page.locator('.notice')).toHaveText(
    /There's no save with the code k7f2q9m\. Saves are kept for 30 days/,
  );
  // The Cookbook still opens, with the Basic recipe.
  await expect.poll(() => hook(page, 'return c.getGraph().blocks.length;')).toBe(5);
});

test('oversized or invalid saves are refused with a clear message', async ({ page }) => {
  await openApp(page);
  const post = (body: string) =>
    page.evaluate(async (body) => {
      const r = await fetch('/api/saves', { method: 'POST', body });
      return { status: r.status, error: ((await r.json()) as { error: string }).error };
    }, body);
  const big = await post(JSON.stringify({ schemaVersion: 1, pad: 'x'.repeat(70_000) }));
  expect(big).toEqual({
    status: 413,
    error: 'This setup is too big to save (69 KB; the limit is 64 KB).',
  });
  const invalid = await post(JSON.stringify({ schemaVersion: 1, blocks: 'none' }));
  expect(invalid.status).toBe(400);
  expect(invalid.error).toMatch(/^This setup can't be saved: /);

  // And in the dialog: a board the service refuses shows the reason.
  await page.route('**/api/saves', (route) =>
    route.fulfill({
      status: 413,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'This setup is too big to save (80 KB; the limit is 64 KB).' }),
    }),
  );
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(
    'This setup is too big to save (80 KB; the limit is 64 KB).',
  );
});
