import { test, expect, type Page } from '@playwright/test';
import { hook, openApp } from './helpers.ts';

// Stage 7: the Recipes menu and the Play view, on a laptop and on a phone.

const columns = (page: Page) => page.getByRole('region', { name: /^(Feed|Input|Axis|Modifiers)$/ });

test('every recipe loads from the Recipes menu and runs', async ({ page }) => {
  const errors = await openApp(page);
  const recipes = (await hook(page, 'return c.recipes;')) as {
    name: string;
    graph: { blocks: { id: string }[] };
  }[];
  expect(recipes.length).toBeGreaterThanOrEqual(4);
  for (const recipe of recipes) {
    await page.getByRole('button', { name: 'Recipes' }).click();
    await page.getByRole('menuitem', { name: new RegExp(`^${recipe.name}`) }).click();
    const ids = (await hook(page, 'return c.getGraph().blocks.map((b) => b.id);')) as string[];
    expect(ids, recipe.name).toEqual(recipe.graph.blocks.map((b) => b.id));
    const start = (await hook(page, 'return c.engine.stats().frames;')) as number;
    await expect
      .poll(() => hook(page, 'return c.engine.stats().frames;'), { message: recipe.name })
      .toBeGreaterThan(start + 5);
  }
  expect(errors).toEqual([]);
});

test('Play view shows only the picture, and the board comes back as it was', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(columns(page)).toHaveCount(0);
  await expect(page.getByRole('banner')).toHaveCount(0);
  const canvas = page.getByTestId('preview').locator('canvas').first();
  const box = (await canvas.boundingBox())!;
  const viewport = page.viewportSize()!;
  // As large as the screen allows, keeping its 4:3 shape.
  expect(Math.max(box.width / viewport.width, box.height / viewport.height)).toBeGreaterThan(0.98);
  await page.getByRole('button', { name: 'See the board' }).click();
  await expect(columns(page)).toHaveCount(4);
  // Same engine, nothing restarted.
  expect(await hook(page, 'return c.engine.stats().setupCounts.webcam1;')).toBe(1);

  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('button', { name: 'See the board' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(columns(page)).toHaveCount(4);
});

test('?play in the address opens in Play view', async ({ page }) => {
  await page.goto('/?play');
  await expect(page.getByRole('button', { name: 'See the board' })).toBeVisible();
  await expect(columns(page)).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('opens in Play view; touch acts as the mouse; the camera can be switched', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'See the board' })).toBeVisible();
    await expect.poll(() => hook(page, 'return Boolean(c.engine);')).toBe(true);
    const canvas = page.getByTestId('preview').locator('canvas').first();
    const box = (await canvas.boundingBox())!;
    expect(box.width).toBeGreaterThan(380);
    // A tap near the right edge moves the mouse there (canvas pixels: 640 wide).
    const mouseX = () => hook(page, 'return c.engine.lastFrame().inputValues.get("mouse1").x;');
    await page.touchscreen.tap(box.x + box.width * 0.9, box.y + box.height / 2);
    await expect.poll(mouseX).toBeGreaterThan(540);
    await page.touchscreen.tap(box.x + box.width * 0.1, box.y + box.height / 2);
    await expect.poll(mouseX).toBeLessThan(100);

    // Phones start on the back camera, not mirrored; the switch goes to the front and back.
    const settings = () =>
      hook(page, 'return c.getGraph().blocks.find((b) => b.id === "webcam1").settings;');
    await expect.poll(settings).toEqual({ camera: 'back', mirror: false });
    await page.getByRole('button', { name: 'Switch camera' }).click();
    await expect.poll(settings).toEqual({ camera: 'front', mirror: true });
    await page.getByRole('button', { name: 'Switch camera' }).click();
    await expect.poll(settings).toEqual({ camera: 'back', mirror: false });
    // Its buttons sit at the bottom, away from the browser's own close button at the top.
    const bar = (await page.locator('.play-bar').boundingBox())!;
    expect(bar.y).toBeGreaterThan(844 / 2);

    await page.getByRole('button', { name: 'See the board' }).click();
    await expect(columns(page)).toHaveCount(4);
  });
});
