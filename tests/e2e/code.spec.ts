import { test, expect, type Page } from '@playwright/test';
import { addBlock, card, hook, openApp, panel } from './helpers.ts';

// Stage 5: the code panel follows the board, and the board follows the code.

const sketch = (page: Page) =>
  hook(page, 'return c.generateSketch(c.getGraph(), c.registry);') as Promise<{
    code: string;
    lineOwners: string[][];
  }>;

const lines = (page: Page) => page.getByTestId('code').locator('.code-line');

const highlighted = (page: Page) =>
  lines(page).evaluateAll((els) =>
    els.flatMap((el, i) => (el.getAttribute('data-highlight') === 'true' ? [i] : [])),
  );

async function selectBlock(page: Page, id: string) {
  if (id === 'results') await page.locator('.results-title').click();
  else await card(page, id).locator('.card-select').click();
}

const isSelected = async (page: Page, id: string) =>
  id === 'results'
    ? (await page.locator('.results-title').getAttribute('aria-pressed')) === 'true'
    : (await card(page, id).getAttribute('data-selected')) === 'true';

/** Every block: selecting it highlights its lines, and clicking its line selects it back. */
async function checkEveryBlock(page: Page) {
  const { lineOwners } = await sketch(page);
  const ids = (await hook(page, 'return c.getGraph().blocks.map((b) => b.id);')) as string[];
  await expect(lines(page)).toHaveCount(lineOwners.length);
  for (const id of ids) {
    const expected = lineOwners.flatMap((o, i) => (o.includes(id) ? [i] : []));
    expect(expected.length, `${id} has lines`).toBeGreaterThan(0);
    await selectBlock(page, id);
    await expect.poll(() => highlighted(page), { message: id }).toEqual(expected);
  }
  // Back the other way: a line owned by one block only selects that block.
  for (const id of ids) {
    const only = lineOwners.findIndex((o) => o.length === 1 && o[0] === id);
    await lines(page).nth(only).click();
    expect(await isSelected(page, id), id).toBe(true);
  }
}

test.beforeEach(async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Show code' }).click();
});

test('highlights each block’s lines in the Basic recipe', async ({ page }) => {
  await checkEveryBlock(page);
});

test('highlights each block’s lines with four Modifiers, Pixels and Shader', async ({ page }) => {
  await addBlock(page, 'Modifiers', 'Invert');
  await addBlock(page, 'Modifiers', 'Pixelate');
  await addBlock(page, 'Modifiers', 'Invert');
  await card(page, 'invert2').locator('.card-select').click();
  await panel(page).getByRole('radio', { name: 'Shader' }).check();
  await expect(page.getByTestId('code')).toContainText('gpu.filter(invertShader)');
  await checkEveryBlock(page);

  // Shared lines (one pixelate function for both Pixelates) select each owner in turn.
  const { lineOwners } = await sketch(page);
  const shared = lineOwners.findIndex((o) => o.includes('pixelate1') && o.includes('pixelate2'));
  await lines(page).nth(shared).click();
  const first = (await isSelected(page, 'pixelate1')) ? 'pixelate1' : 'pixelate2';
  await lines(page).nth(shared).click();
  expect(await isSelected(page, first === 'pixelate1' ? 'pixelate2' : 'pixelate1')).toBe(true);
});

test('updates live as the graph changes', async ({ page }) => {
  const code = page.getByTestId('code');
  await expect(code).toContainText('pixelate(frame, floor(map(axis1, 0, 1, 1, 20)));');
  await card(page, 'axis1').locator('.card-select').click();
  await panel(page).getByLabel('pixelate1 block size').uncheck();
  await expect(code).toContainText('pixelate(frame, 6);');
  expect(await code.textContent()).toBe((await sketch(page)).code);
});

test('Copy code puts the full sketch on the clipboard', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright cannot read the WebKit clipboard');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await addBlock(page, 'Modifiers', 'Invert');
  await page.getByRole('button', { name: 'Copy code' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe((await sketch(page)).code);
  expect(copied).toContain('function invert(');
});
