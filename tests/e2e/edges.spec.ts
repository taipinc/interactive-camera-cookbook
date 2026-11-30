import { test, expect, type Page } from '@playwright/test';
import { addBlock, card, hook, openApp, panel } from './helpers.ts';

// Stage 7: the edge cases in SPEC.md "Technical constraints and scope".

/** The webcam's picture from the last frame: how many colors, and is it the sample scene? */
const webcamColors = (page: Page) =>
  hook(
    page,
    `const img = c.engine.readImage('webcam1'); if (!img) return 0;
     img.loadPixels(); const seen = new Set();
     for (let i = 0; i < img.pixels.length; i += 4)
       seen.add(img.pixels[i] * 65536 + img.pixels[i + 1] * 256 + img.pixels[i + 2]);
     return seen.size;`,
  );

for (const [name, script, message] of [
  [
    'Camera permission denied',
    `MediaDevices.prototype.getUserMedia = () =>
       Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));`,
    /The camera is blocked, so the sample picture is showing/,
  ],
  [
    'No camera',
    `MediaDevices.prototype.getUserMedia = () =>
       Promise.reject(new DOMException('Requested device not found', 'NotFoundError'));`,
    /No camera was found, so the sample picture is showing/,
  ],
  [
    'No camera support (not a secure page)',
    // As on a plain http page, where browsers leave navigator.mediaDevices out.
    `Object.defineProperty(navigator, 'mediaDevices', {
       value: undefined, writable: true, configurable: true });
     navigator.webkitGetUserMedia = undefined;`,
    /only use the camera on a secure \(https\) page/,
  ],
] as const) {
  test(`${name}: a clear message, and the sample picture as the Feed`, async ({ page }) => {
    await page.addInitScript(script);
    const errors = await openApp(page);
    await expect(page.getByTestId('preview').locator('..').getByRole('status')).toHaveText(message);
    // The sample scene has many colors; a black or missing frame has one or none.
    await expect.poll(() => webcamColors(page)).toBeGreaterThan(100);
    expect(errors).toEqual([]);
  });
}

test('a video the browser cannot play gives a clear message', async ({ page }) => {
  await openApp(page);
  await addBlock(page, 'Feed', 'Video file');
  await card(page, 'videoFile1').locator('.card-select').click();
  await panel(page)
    .getByLabel('File')
    .setInputFiles({
      name: 'broken.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from('this is not a video at all'.repeat(100)),
    });
  await expect(page.getByText("This browser can't play broken.mp4.")).toBeVisible();
});

test('a file that is too large is refused with a clear message', async ({ page }) => {
  await openApp(page);
  await addBlock(page, 'Feed', 'Image file');
  await card(page, 'imageFile1').locator('.card-select').click();
  await panel(page)
    .getByLabel('File')
    .setInputFiles({
      name: 'huge.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(26 * 1024 * 1024),
    });
  await expect(panel(page).getByRole('alert')).toHaveText(
    /This file is 26 MB\. Pictures can be up to 25 MB/,
  );
  await expect(card(page, 'imageFile1')).toContainText('choose a file');
});

test('no WebGL: Shader Modifiers run on Pixels and the switch says why', async ({ page }) => {
  await page.addInitScript(`
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      if (/webgl/i.test(type)) return null;
      return getContext.call(this, type, ...rest);
    };`);
  const errors = await openApp(page);
  expect(await hook(page, 'return c.engine.shaderAvailable();')).toBe(false);
  await addBlock(page, 'Modifiers', 'Invert');
  await card(page, 'invert1').locator('.card-select').click();
  await expect(panel(page).getByRole('radio', { name: 'Shader' })).toBeDisabled();
  await expect(panel(page)).toContainText("This browser can't run shaders, so it uses Pixels.");
  // A graph that asks for Shader (say, a saved one) still runs, on Pixels.
  await hook(
    page,
    `const g = structuredClone(c.getGraph());
     g.blocks.find((b) => b.id === 'invert1').settings = { runOn: 'shader' };
     c.engine.setGraph(g);`,
  );
  const frames = (await hook(page, 'return c.engine.stats().frames;')) as number;
  await expect
    .poll(() => hook(page, 'return c.engine.stats().frames;'))
    .toBeGreaterThan(frames + 10);
  expect(await hook(page, 'return c.engine.lastFrame().transfers.up;')).toBe(0);
  expect(errors).toEqual([]);
});
