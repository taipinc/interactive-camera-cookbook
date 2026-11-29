import { test, expect, type Page } from '@playwright/test';

// Browser tests for the stage 1 debug page and the preview engine.

interface Probe {
  setups: Record<string, number>;
  fps: number;
  frames: number;
  axis1: number | undefined;
  hasWebcamImage: boolean;
  blocks: string[];
}

async function probe(page: Page): Promise<Probe> {
  return page.evaluate(() => {
    const { engine } = (window as any).__cookbook;
    const stats = engine.stats();
    const frame = engine.lastFrame();
    return {
      setups: stats.setupCounts,
      fps: stats.fps,
      frames: stats.frames,
      axis1: frame?.axisValues.get('axis1'),
      hasWebcamImage: Boolean(frame?.images.get('webcam1')),
      blocks: frame ? [...frame.images.keys()] : [],
    };
  });
}

async function openDebug(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/debug.html');
  await expect(page.getByTestId('status')).toHaveText('Graph applied');
  return errors;
}

test.describe('debug page with a camera', () => {
  test.skip(({ browserName }) => browserName === 'webkit', 'WebKit has no fake camera');

  test('shows the webcam, pixelated by mouse x', async ({ page }) => {
    const errors = await openDebug(page);
    await expect
      .poll(async () => (await probe(page)).hasWebcamImage, { timeout: 15_000 })
      .toBe(true);

    const canvas = page.locator('#canvas canvas');
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + 2, box.y + box.height / 2);
    await expect.poll(async () => (await probe(page)).axis1).toBeLessThan(0.05);
    await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2);
    await expect.poll(async () => (await probe(page)).axis1).toBeGreaterThan(0.95);

    await expect.poll(async () => (await probe(page)).fps, { timeout: 5_000 }).toBeGreaterThan(20);
    expect(errors).toEqual([]);
  });

  test('changing the JSON at runtime does not restart the camera', async ({ page }) => {
    const errors = await openDebug(page);
    await expect
      .poll(async () => (await probe(page)).hasWebcamImage, { timeout: 15_000 })
      .toBe(true);

    // Edit a setting and a parameter by hand.
    const json = page.getByTestId('json');
    const graph = JSON.parse(await json.inputValue());
    graph.blocks.find((b: { id: string }) => b.id === 'axis1').settings.invert = true;
    graph.blocks.find((b: { id: string }) => b.id === 'pixelate1').params = { size: 3 };
    await json.fill(JSON.stringify(graph, null, 2));
    await expect(page.getByTestId('status')).toHaveText('Graph applied');

    // Switch to a recipe that adds an Invert running on Shader, then flip it to Pixels.
    await page.getByRole('button', { name: 'Basic + Invert' }).click();
    await expect.poll(async () => (await probe(page)).blocks).toContain('invert1');
    const withInvert = JSON.parse(await json.inputValue());
    withInvert.blocks.find((b: { id: string }) => b.id === 'invert1').settings.runOn = 'pixels';
    await json.fill(JSON.stringify(withInvert, null, 2));
    await expect(page.getByTestId('status')).toHaveText('Graph applied');

    const frames = (await probe(page)).frames;
    await expect.poll(async () => (await probe(page)).frames).toBeGreaterThan(frames + 10);
    const { setups } = await probe(page);
    expect(setups.webcam1).toBe(1);
    expect(setups.mouse1).toBe(1);
    await expect(page.getByTestId('stats')).toContainText('webcam1 started 1×');
    expect(errors).toEqual([]);
  });

  test('an invalid edit is reported and the last good graph keeps running', async ({ page }) => {
    await openDebug(page);
    await page.getByTestId('json').fill('{ "schemaVersion": 1, ');
    await expect(page.getByTestId('status')).toContainText('JSON');
    const frames = (await probe(page)).frames;
    await expect.poll(async () => (await probe(page)).frames).toBeGreaterThan(frames + 10);
  });
});

test('Invert on Shader matches Invert on Pixels', async ({ page }) => {
  await openDebug(page);
  await expect.poll(async () => (await probe(page)).frames).toBeGreaterThan(0);

  // Runs both implementations on the same gradient image and returns the largest difference.
  // A gradient (not a flat color) also catches a flipped or shifted image from the GPU.
  const result = await page.evaluate(() => {
    const { engine, registry } = (window as any).__cookbook;
    const services = engine.frameServices();
    const def = registry.invert;
    const make = () => {
      const img = services.createImage();
      img.loadPixels();
      for (let y = 0; y < services.height; y++) {
        for (let x = 0; x < services.width; x++) {
          const i = (x + y * services.width) * 4;
          img.pixels[i] = x;
          img.pixels[i + 1] = y * 2;
          img.pixels[i + 2] = (x + y) % 256;
          img.pixels[i + 3] = 255;
        }
      }
      img.updatePixels();
      return img;
    };
    const out: Record<string, number> = {};
    for (const amount of [1, 0.5, 0]) {
      const a = make();
      const b = make();
      services.runPixels(def.implementations.pixels, a, [amount]);
      services.runShader(def.implementations.shader, b, { amount });
      a.loadPixels();
      b.loadPixels();
      let maxDiff = 0;
      for (let i = 0; i < a.pixels.length; i++) {
        maxDiff = Math.max(maxDiff, Math.abs(a.pixels[i] - b.pixels[i]));
      }
      out[String(amount)] = maxDiff;
    }
    return out;
  });
  expect(result['1']).toBeLessThanOrEqual(2);
  expect(result['0.5']).toBeLessThanOrEqual(2);
  expect(result['0']).toBeLessThanOrEqual(2);
});
