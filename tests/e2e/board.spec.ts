import { test, expect, type Page } from '@playwright/test';
import { addBlock, card, FAKE_CAMERA, hook, openApp, panel, webGLAvailable } from './helpers.ts';

// Stage 4: cables, dragging, thumbnails and readouts, and Shader steps staying on the GPU.

const port = (page: Page, id: string, direction: 'in' | 'out') =>
  page.locator(`.port[data-port="${id}"][data-direction="${direction}"]`);

/** Drags with the mouse from the centre of one element to the centre of another. */
async function drag(
  page: Page,
  from: { boundingBox(): Promise<Box | null> },
  to: Box | { boundingBox(): Promise<Box | null> },
) {
  const a = (await from.boundingBox())!;
  const b = 'x' in to ? to : (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
}
type Box = { x: number; y: number; width: number; height: number };

/** For every cable: how far each end is from the centre of its port, in screen pixels. */
const cableGaps = (page: Page) =>
  page.evaluate(() => {
    const gaps: number[] = [];
    for (const path of document.querySelectorAll<SVGPathElement>('path.cable-line')) {
      const [from, to] = path.dataset.cable!.split('>');
      const ctm = path.getScreenCTM()!;
      const length = path.getTotalLength();
      if (length === 0) {
        gaps.push(Infinity);
        continue;
      }
      const ends = [path.getPointAtLength(0), path.getPointAtLength(length)];
      const ports = [
        document.querySelector(`.port[data-port="${from}"][data-direction="out"]`)!,
        document.querySelector(`.port[data-port="${to}"][data-direction="in"]`)!,
      ];
      ends.forEach((p, i) => {
        const screen = new DOMPoint(p.x, p.y).matrixTransform(ctm);
        const r = ports[i]!.getBoundingClientRect();
        gaps.push(Math.hypot(screen.x - (r.left + r.width / 2), screen.y - (r.top + r.height / 2)));
      });
    }
    return gaps;
  });

const graph = (page: Page) =>
  hook(page, 'return c.getGraph();') as Promise<{
    blocks: { id: string }[];
    cables: { from: { block: string; port: string }; to: { block: string; port: string } }[];
  }>;

test('cables stay attached when the window resizes and the page scrolls', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openApp(page);
  await addBlock(page, 'Modifiers', 'Invert');
  await addBlock(page, 'Modifiers', 'Pixelate');
  await expect(page.locator('path.cable-line')).toHaveCount(6);
  await expect.poll(async () => Math.max(...(await cableGaps(page)))).toBeLessThan(1.5);

  for (const size of [
    { width: 1100, height: 700 }, // properties panel moves below
    { width: 900, height: 600 }, // two-column board
    { width: 1600, height: 500 },
  ]) {
    await page.setViewportSize(size);
    await expect.poll(async () => Math.max(...(await cableGaps(page)))).toBeLessThan(1.5);
  }
  await page.mouse.wheel(0, 300);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect.poll(async () => Math.max(...(await cableGaps(page)))).toBeLessThan(1.5);
});

test('dragging an image cable onto a value port is refused with a hint', async ({ page }) => {
  await openApp(page);
  const before = await graph(page);
  await drag(page, port(page, 'webcam1:image', 'out'), port(page, 'pixelate1:size', 'in'));
  await expect(page.locator('.drag-hint')).toHaveText(
    'An image cable only connects to an image port',
  );
  expect(await graph(page)).toEqual(before);
  await expect(page.locator('.drag-hint')).toHaveCount(0, { timeout: 5_000 }); // the hint fades
});

test('connects by dragging between ports, and lifting a cable off disconnects it', async ({
  page,
}) => {
  await openApp(page);
  // mouse1 y → axis1 in replaces mouse1 x → axis1 in.
  await drag(page, port(page, 'mouse1:y', 'out'), port(page, 'axis1:in', 'in'));
  await expect(card(page, 'axis1')).toContainText('mouse1 y');

  // An Input can't go straight to a Modifier.
  await drag(page, port(page, 'mouse1:x', 'out'), port(page, 'pixelate1:size', 'in'));
  await expect(page.locator('.drag-hint')).toHaveText('Input values go through an Axis first');

  // Lift the Axis cable off Pixelate's size and drop it on empty board.
  const board = (await page.locator('.board').boundingBox())!;
  await drag(page, port(page, 'pixelate1:size', 'in'), {
    x: board.x + 4,
    y: board.y + board.height - 4,
    width: 0,
    height: 0,
  });
  await expect(card(page, 'pixelate1')).toContainText('block size 6');
  // And drag it back, from the Axis side.
  await drag(page, port(page, 'axis1:out', 'out'), port(page, 'pixelate1:size', 'in'));
  await expect(card(page, 'pixelate1')).toContainText('block size by axis1');
});

test('reorders Modifiers by dragging their cards', async ({ page }) => {
  await openApp(page);
  await addBlock(page, 'Modifiers', 'Invert');
  const pixelate = (await card(page, 'pixelate1').boundingBox())!;
  await drag(page, card(page, 'invert1').locator('.card-name'), {
    ...pixelate,
    y: pixelate.y - pixelate.height / 2 + 4,
  });
  const chain = (await graph(page)).cables
    .filter((c) => c.to.port === 'image')
    .map((c) => `${c.from.block}>${c.to.block}`)
    .sort();
  expect(chain).toEqual(['invert1>pixelate1', 'pixelate1>results', 'webcam1>invert1']);
  // The panel's buttons do the same.
  await card(page, 'invert1').click();
  await panel(page).getByRole('button', { name: 'Move down' }).click();
  const back = (await graph(page)).cables.find((c) => c.from.block === 'webcam1')!;
  expect(back.to.block).toBe('pixelate1');
});

test.describe('with a camera', () => {
  test.skip(({ browserName }) => browserName === 'webkit', 'WebKit has no fake camera');

  test('thumbnails and readouts update live, keeping the preview above 30 fps', async ({
    page,
  }) => {
    await openApp(page);
    await addBlock(page, 'Modifiers', 'Invert');
    await addBlock(page, 'Modifiers', 'Pixelate');
    // A thumbnail's pixels, hashed. The fake camera's picture moves, so this changes.
    const hash = (id: string) =>
      page.getByTestId(`thumb-${id}`).evaluate((canvas: HTMLCanvasElement) => {
        const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
        let h = 0;
        for (let i = 0; i < data.length; i += 7) h = (h * 31 + data[i]!) | 0;
        return h;
      });
    for (const id of ['webcam1', 'pixelate1', 'invert1', 'pixelate2']) {
      const first = await hash(id);
      await expect.poll(() => hash(id), { timeout: 5_000 }).not.toBe(first);
    }

    // Adding blocks can scroll the page (the add menu is tall): bring the preview back.
    await page.getByTestId('preview').scrollIntoViewIfNeeded();
    const box = (await page.getByTestId('preview').boundingBox())!;
    await page.mouse.move(box.x + 4, box.y + box.height / 2);
    const axis = page.getByTestId('readout-axis1');
    await expect.poll(() => axis.getAttribute('data-value')).toMatch(/^0\.0/);
    await page.mouse.move(box.x + box.width - 4, box.y + box.height / 2);
    await expect.poll(() => axis.getAttribute('data-value')).toMatch(/^(0\.9|1\.0)/);

    await page.waitForTimeout(2_000); // one full fps window with thumbnails running
    expect(await hook(page, 'return c.engine.stats().fps;')).toBeGreaterThan(30);
  });
});

test('the preview shows the result of Shader steps, as it does for Pixels', async ({ page }) => {
  await openApp(page);
  test.skip(!(await webGLAvailable(page)), 'This browser has no WebGL');
  await page.evaluate(FAKE_CAMERA);
  const centre = async (runOn: string) => {
    await page.evaluate((runOn) => {
      const c = (window as any).__cookbook;
      c.testEngine?.destroy();
      document.getElementById('test-engine')?.remove();
      const host = document.createElement('div');
      host.id = 'test-engine';
      document.body.prepend(host);
      const pixels: number[] = [];
      for (let i = 0; i < 160 * 120; i++) pixels.push(10, 20, 30, 255); // one flat color
      (window as any).installFakeCamera(pixels, 160, 120);
      const graph = {
        schemaVersion: 1,
        settings: { workingWidth: 160, workingHeight: 120 },
        blocks: [
          { id: 'webcam1', type: 'webcam', label: 'webcam1' },
          { id: 'invert1', type: 'invert', label: 'invert1', settings: { runOn } },
          {
            id: 'invert2',
            type: 'invert',
            label: 'invert2',
            params: { amount: 0.5 },
            settings: { runOn },
          },
          { id: 'results', type: 'results', label: 'results' },
        ],
        cables: [
          { from: { block: 'webcam1', port: 'image' }, to: { block: 'invert1', port: 'image' } },
          { from: { block: 'invert1', port: 'image' }, to: { block: 'invert2', port: 'image' } },
          { from: { block: 'invert2', port: 'image' }, to: { block: 'results', port: 'image' } },
        ],
      };
      c.testEngine = new c.Engine(host, c.loadGraph(graph, c.registry).value, c.registry, {
        canvasWidth: 640,
        canvasHeight: 480,
      });
      // With thumbnails, as in the app.
      for (const id of ['invert1', 'invert2']) {
        const thumb = document.createElement('canvas');
        c.testEngine.setThumbnail(id, thumb);
      }
    }, runOn);
    await expect.poll(() => hook(page, 'return c.testEngine.stats().frames;')).toBeGreaterThan(5);
    // Several frames: thumbnails are drawn every other frame.
    const samples: number[][] = [];
    for (let i = 0; i < 4; i++) {
      samples.push(
        await page.evaluate(() =>
          Array.from(
            document
              .querySelector<HTMLCanvasElement>('#test-engine canvas')!
              .getContext('2d')!
              .getImageData(320, 240, 1, 1).data,
          ),
        ),
      );
      await page.waitForTimeout(37);
    }
    return samples.flatMap((s) => s.slice(0, 3));
  };
  // Invert 1 then half an Invert: (10, 20, 30) → (245, 235, 225) → about (128, 128, 128).
  const pixels = await centre('pixels');
  const shader = await centre('shader');
  for (const value of [...pixels, ...shader]) {
    expect(Math.abs(value - 127.5)).toBeLessThanOrEqual(2);
  }
});

test('an engine destroyed right after it was created leaves nothing running', async ({ page }) => {
  // React's dev mode mounts the preview, unmounts it and mounts it again at once.
  await openApp(page);
  const left = await page.evaluate(async () => {
    const c = (window as any).__cookbook;
    const host = document.createElement('div');
    document.body.prepend(host);
    const engine = new c.Engine(host, c.getGraph(), c.registry, {
      canvasWidth: 64,
      canvasHeight: 48,
    });
    engine.destroy();
    await new Promise((resolve) => setTimeout(resolve, 500));
    return { canvases: host.querySelectorAll('canvas').length, frames: engine.stats().frames };
  });
  expect(left).toEqual({ canvases: 0, frames: 0 });
});
