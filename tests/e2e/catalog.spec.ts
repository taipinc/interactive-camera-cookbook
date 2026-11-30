import { test, expect } from '@playwright/test';
import { addBlock, card, generatedCode, hook, openApp, panel } from './helpers.ts';

// Stage 6: the full block catalog in the interface. (The consistency tests check that each
// block's preview matches its code; these check the settings that drive them.)

test('Blur: choosing a kind changes its parameters, ports and code', async ({ page }) => {
  await openApp(page);
  await addBlock(page, 'Modifiers', 'Blur');
  await card(page, 'blur1').locator('.card-select').click();
  await expect(panel(page).getByRole('group', { name: 'radius' })).toBeVisible();
  await panel(page).getByLabel('Kind').selectOption('motion');
  await expect(panel(page).getByRole('group', { name: 'radius' })).toHaveCount(0);
  await expect(panel(page).getByRole('group', { name: 'angle' })).toBeVisible();
  await expect(page.locator('.port[data-port="blur1:angle"]')).toHaveCount(1);
  await expect(page.locator('.port[data-port="blur1:radius"]')).toHaveCount(0);
  await expect(card(page, 'blur1')).toContainText('motion');
  const code = await generatedCode(page);
  expect(code).toContain('motionBlur(frame, 12, 0);');
  expect(code).toContain('function motionBlur(img, trail, angle)');
  expect(code).not.toContain('function boxBlur');
});

test('every Modifier is in the add menu with a picture of its effect', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Add to Modifiers' }).click();
  const types = [
    'brightnessContrast',
    'invert',
    'threshold',
    'posterize',
    'colorChannels',
    'pixelate',
    'mirror',
    'shift',
    'blur',
  ];
  for (const type of types) {
    // Each example is the sample picture run through the Modifier: not blank, not all one color.
    const colors = await page
      .getByTestId(`example-${type}`)
      .evaluate((canvas: HTMLCanvasElement) => {
        const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
        const seen = new Set<number>();
        for (let i = 0; i < data.length; i += 4)
          seen.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!);
        return seen.size;
      });
    expect(colors, type).toBeGreaterThan(1);
  }
});

test('Keyboard: the key picker records the next key pressed', async ({ page }) => {
  await openApp(page);
  await addBlock(page, 'Input', 'Keyboard');
  await card(page, 'keyboard1').locator('.card-select').click();
  const picker = panel(page).getByLabel('Key');
  await expect(picker).toHaveValue('A');
  await picker.focus();
  await page.keyboard.press('q');
  await expect(picker).toHaveValue('Q');
  await expect(card(page, 'keyboard1')).toContainText('key Q');
});

test('Image file: a chosen picture shows in the preview; its name goes into the code', async ({
  page,
}) => {
  await openApp(page);
  await addBlock(page, 'Feed', 'Image file');
  await card(page, 'imageFile1').locator('.card-select').click();
  await expect(card(page, 'imageFile1')).toContainText('choose a file');
  // A small PNG: red on the left half, blue on the right.
  const png = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 40;
    canvas.height = 30;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(0, 0, 20, 30);
    ctx.fillStyle = '#0000ff';
    ctx.fillRect(20, 0, 20, 30);
    const blob = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!)));
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  });
  await panel(page)
    .getByLabel('File')
    .setInputFiles({ name: 'flag.png', mimeType: 'image/png', buffer: Buffer.from(png) });
  await expect(card(page, 'imageFile1')).toContainText('flag.png');
  // Start the chain from it (in the Results properties).
  await page.locator('.results-title').click();
  await panel(page).getByLabel('Starts from').selectOption('imageFile1');
  await expect
    .poll(() =>
      hook(
        page,
        `const img = c.engine.readImage('imageFile1'); if (!img) return null;
         img.loadPixels(); return [img.pixels[0], img.pixels[2], img.pixels[(img.width - 1) * 4 + 2]];`,
      ),
    )
    .toEqual([255, 0, 255]);
  const code = await generatedCode(page);
  expect(code).toContain("imageFile1 = await loadImage('flag.png');");
  expect(code).toContain('async function setup() {');
});

test('Slider and Button appear under the picture and drive their values', async ({ page }) => {
  await openApp(page);
  await addBlock(page, 'Input', 'Slider');
  await addBlock(page, 'Input', 'Button');
  const preview = page.getByTestId('preview');
  const slider = preview.getByRole('slider', { name: 'slider1' });
  const button = preview.getByRole('button', { name: 'button1' });
  await expect(slider).toBeVisible();
  await expect(button).toBeVisible();
  const values = () =>
    hook(
      page,
      `const f = c.engine.lastFrame();
       return [f.inputValues.get('slider1')?.value, f.inputValues.get('button1')?.pressed];`,
    );
  await expect.poll(values).toEqual([50, 0]);
  await slider.fill('80');
  await expect.poll(values).toEqual([80, 0]);
  const box = (await button.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(values).toEqual([80, 1]);
  await page.mouse.up();
  await expect.poll(values).toEqual([80, 0]);
  // Removing the block removes its control.
  await card(page, 'slider1').locator('.card-select').click();
  await panel(page).getByRole('button', { name: 'Remove slider1' }).click();
  await expect(slider).toHaveCount(0);
});
