import { test, expect } from '@playwright/test';
import { addBlock, card, generatedCode, hook, openApp, panel, webGLAvailable } from './helpers.ts';

test('builds the Basic recipe from an empty board using only the interface', async ({ page }) => {
  const errors = await openApp(page);
  const basicCode = (await hook(
    page,
    'return c.generateSketch(c.getGraph(), c.registry).code;',
  )) as string;

  await page.getByRole('button', { name: 'Clear board' }).click();
  await expect(card(page, 'webcam1')).toHaveCount(0);

  await addBlock(page, 'Feed', 'Webcam');
  await addBlock(page, 'Input', 'Mouse');
  await addBlock(page, 'Axis', 'Axis');
  await expect(panel(page).getByRole('textbox', { name: 'Name' })).toHaveValue('axis1'); // new block selected
  await panel(page).getByLabel('Reads').selectOption('mouse1.x');
  await addBlock(page, 'Modifiers', 'Pixelate');
  await card(page, 'axis1').click();
  await panel(page).getByLabel('pixelate1 block size').check();

  await expect(card(page, 'axis1')).toContainText('mouse1 x');
  await expect(card(page, 'pixelate1')).toContainText('block size by axis1');
  expect(await generatedCode(page)).toBe(basicCode);
  expect(errors).toEqual([]);
});

test('removing blocks cleans up their connections', async ({ page }) => {
  await openApp(page);

  // Removing the Axis: Pixelate goes back to its manual value.
  await card(page, 'axis1').click();
  await panel(page).getByRole('button', { name: 'Remove axis1' }).click();
  await expect(card(page, 'axis1')).toHaveCount(0);
  await expect(card(page, 'pixelate1')).toContainText('block size 6');
  let code = await generatedCode(page);
  expect(code).toContain('pixelate(frame, 6);');
  expect(code).not.toContain('axis1');
  expect(code).not.toContain('mouse1'); // nothing uses the mouse now

  // Removing the only Modifier: the camera goes straight to Results.
  await card(page, 'pixelate1').click();
  await panel(page).getByRole('button', { name: 'Remove pixelate1' }).click();
  code = await generatedCode(page);
  expect(code).not.toContain('pixelate');
  expect(code).toContain('frame = webcam1.get();');

  // Removing the Feed: nothing reaches Results.
  await card(page, 'webcam1').click();
  await panel(page).getByRole('button', { name: 'Remove webcam1' }).click();
  expect(await generatedCode(page)).toContain('background(0);');
  const graph = (await hook(page, 'return c.getGraph();')) as { cables: unknown[] };
  expect(graph.cables).toEqual([]);
});

test('connects and disconnects from the properties panel', async ({ page }) => {
  await openApp(page);
  await addBlock(page, 'Modifiers', 'Invert');
  await addBlock(page, 'Axis', 'Axis'); // axis2
  await panel(page).getByLabel('Reads').selectOption('mouse1.y');
  await panel(page).getByLabel('invert1 amount').check();
  await expect(card(page, 'invert1')).toContainText('amount by axis2');

  // The Modifier side shows and changes the same connection.
  await card(page, 'invert1').click();
  const controlledBy = panel(page).getByRole('group', { name: 'amount' }).getByRole('combobox');
  await expect(controlledBy).toHaveValue('axis2');
  await controlledBy.selectOption('');
  await expect(card(page, 'invert1')).toContainText('amount 1');
  await panel(page).getByRole('group', { name: 'amount' }).getByRole('slider').fill('0.4');
  await expect(card(page, 'invert1')).toContainText('amount 0.4');
  expect(await generatedCode(page)).toContain('invert(frame, 0.4);');
});

test('renames blocks and refuses duplicate names', async ({ page }) => {
  await openApp(page);
  await card(page, 'axis1').click();
  const name = panel(page).getByRole('textbox', { name: 'Name' });
  await name.fill('mouse1');
  await expect(panel(page).getByText('Another block is called mouse1')).toBeVisible();
  await name.fill('speed');
  await name.press('Enter');
  await expect(card(page, 'axis1')).toContainText('speed');
  expect(await generatedCode(page)).toContain('let speed = constrain(');
});

test('Run on switches Invert between Pixels and Shader', async ({ page }) => {
  await openApp(page);
  await addBlock(page, 'Modifiers', 'Invert');
  const shader = panel(page).getByRole('radio', { name: 'Shader' });
  if (!(await webGLAvailable(page))) {
    await expect(shader).toBeDisabled();
    await expect(panel(page).getByText("This browser can't run shaders")).toBeVisible();
    return;
  }
  await shader.check();
  await expect(card(page, 'invert1')).toContainText('on shader');
  expect(await generatedCode(page)).toContain('gpu.filter(invertShader);');
  await panel(page).getByRole('radio', { name: 'Pixels' }).check();
  expect(await generatedCode(page)).not.toContain('WEBGL');
});

test.describe('with a camera', () => {
  test.skip(({ browserName }) => browserName === 'webkit', 'WebKit has no fake camera');

  const probe = (page: Parameters<typeof hook>[0]) =>
    hook(
      page,
      `const f = c.engine.lastFrame(); const s = c.engine.stats();
       return { webcam: Boolean(f && f.images.get('webcam1')), axis1: f && f.axisValues.get('axis1'),
                fps: s.fps, setups: s.setupCounts };`,
    ) as Promise<{ webcam: boolean; axis1: number; fps: number; setups: Record<string, number> }>;

  test('shows the webcam, pixelated by mouse x', async ({ page }) => {
    const errors = await openApp(page);
    await expect.poll(async () => (await probe(page)).webcam, { timeout: 15_000 }).toBe(true);
    const box = (await page.getByTestId('preview').boundingBox())!;
    await page.mouse.move(box.x + 2, box.y + box.height / 2);
    await expect.poll(async () => (await probe(page)).axis1).toBeLessThan(0.05);
    await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2);
    await expect.poll(async () => (await probe(page)).axis1).toBeGreaterThan(0.95);
    await expect.poll(async () => (await probe(page)).fps, { timeout: 5_000 }).toBeGreaterThan(20);
    expect(errors).toEqual([]);
  });

  test('editing does not restart the camera', async ({ page }) => {
    await openApp(page);
    await expect.poll(async () => (await probe(page)).webcam, { timeout: 15_000 }).toBe(true);
    await card(page, 'webcam1').click();
    await panel(page).getByLabel('Mirror like a selfie').uncheck();
    await card(page, 'axis1').click();
    await panel(page).getByLabel('Flip (1 becomes 0)').check();
    await addBlock(page, 'Modifiers', 'Invert');
    if (await webGLAvailable(page))
      await panel(page).getByRole('radio', { name: 'Shader' }).check();
    await card(page, 'pixelate1').click();
    await panel(page)
      .getByRole('group', { name: 'block size' })
      .getByRole('combobox')
      .selectOption('');
    await panel(page).getByRole('group', { name: 'block size' }).getByRole('slider').fill('3');
    await card(page, 'webcam1').click();
    await panel(page).getByRole('textbox', { name: 'Name' }).fill('camera');
    await panel(page).getByRole('textbox', { name: 'Name' }).press('Enter');
    await expect(card(page, 'webcam1')).toContainText('camera');
    const { setups } = await probe(page);
    expect(setups.webcam1).toBe(1);
  });
});

test('Invert on Shader matches Invert on Pixels', async ({ page }) => {
  await openApp(page);
  test.skip(!(await webGLAvailable(page)), 'This browser has no WebGL');
  await expect.poll(() => hook(page, 'return c.engine.stats().frames;')).toBeGreaterThan(0);
  // Both implementations on the same gradient; a gradient also catches a flipped GPU image.
  const result = (await hook(
    page,
    `const services = c.engine.frameServices();
     const def = c.registry.invert;
     const make = () => {
       const img = services.createImage();
       img.loadPixels();
       for (let y = 0; y < services.height; y++) for (let x = 0; x < services.width; x++) {
         const i = (x + y * services.width) * 4;
         img.pixels[i] = x; img.pixels[i + 1] = y * 2; img.pixels[i + 2] = (x + y) % 256; img.pixels[i + 3] = 255;
       }
       img.updatePixels();
       return img;
     };
     const out = {};
     for (const amount of [1, 0.5, 0]) {
       const a = make(); const b = make();
       services.runPixels(def.implementations.pixels, a, [amount]);
       services.runShader(def.implementations.shader, b, { amount });
       a.loadPixels(); b.loadPixels();
       let max = 0;
       for (let i = 0; i < a.pixels.length; i++) max = Math.max(max, Math.abs(a.pixels[i] - b.pixels[i]));
       out[amount] = max;
     }
     return out;`,
  )) as Record<string, number>;
  for (const amount of ['1', '0.5', '0']) expect(result[amount]).toBeLessThanOrEqual(2);
});
