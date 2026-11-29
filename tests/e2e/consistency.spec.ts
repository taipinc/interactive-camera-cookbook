import { test, expect, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import basic from '../../src/recipes/basic.json' with { type: 'json' };
import { openApp, webGLAvailable } from './helpers.ts';

// Consistency test (SPEC: "Consistency check"): the preview engine and the generated sketch
// run on the same still image, and their output pixels are compared. Pixels Modifiers must
// match exactly; anything running on Shader may differ by GPU rounding (TOLERANCE).
//
// The generated sketch runs like it does in the p5.js web editor: an index.html loading
// p5.min.js (the classic build, global mode) and then sketch.js. Both sides get the same fake
// camera whose picture is the still image.

const W = 160;
const H = 120;
const TOLERANCE = 2;
const P5_MIN = readFileSync('node_modules/p5/lib/p5.min.js', 'utf8');
const PHOTO = 'D757-144.jpg'; // optional local photo, not in the repo

type Graph = typeof basic & { blocks: Record<string, unknown>[] };

/** Gradients, hard edges, a checkerboard and pure color patches. */
function testPattern(): number[] {
  const px: number[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r = Math.round((x * 255) / (W - 1));
      let g = Math.round((y * 255) / (H - 1));
      let b = ((x >> 3) + (y >> 3)) % 2 ? 230 : 20;
      if (x < 20 && y < 20) [r, g, b] = [255, 0, 0];
      if (x >= 140 && y >= 100) [r, g, b] = [0, 0, 255];
      if (x >= 70 && x < 90 && y >= 50 && y < 70) [r, g, b] = [255, 255, 255];
      px.push(r, g, b, 255);
    }
  }
  return px;
}

/** Installs a fake camera on p5: createCapture returns an object serving the still image. */
const FAKE_CAMERA = `
window.installFakeCamera = function (pixels, w, h) {
  p5.prototype.createCapture = function () {
    var inst = this;
    var still = null;
    var options = Array.prototype.find.call(arguments, function (a) { return a && typeof a === 'object'; });
    return {
      flipped: Boolean(options && options.flipped),
      elt: { readyState: 4, videoWidth: w, srcObject: null },
      size: function () {},
      hide: function () {},
      remove: function () {},
      get: function () {
        if (!still) {
          still = inst.createImage(w, h);
          still.loadPixels();
          for (var i = 0; i < pixels.length; i++) still.pixels[i] = pixels[i];
          still.updatePixels();
        }
        var copy = still.get();
        if (this.flipped) {
          copy.loadPixels();
          for (var y = 0; y < h; y++) {
            for (var x = 0; x < w; x++) {
              var a = (x + y * w) * 4;
              var b = (w - 1 - x + y * w) * 4;
              for (var k = 0; k < 4; k++) copy.pixels[a + k] = still.pixels[b + k];
            }
          }
          copy.updatePixels();
        }
        return copy;
      },
    };
  };
};`;

// ---- graphs: together they use every block type, both Run on choices, and Axis settings ----

function chain(mods: Record<string, unknown>[], extra: Partial<Graph> = {}): Graph {
  const graph = structuredClone(basic) as Graph;
  graph.blocks = graph.blocks.filter((b) => b.id !== 'pixelate1' && b.id !== 'results');
  graph.cables = graph.cables.filter((c) => c.from.block === 'mouse1');
  let prev = 'webcam1';
  for (const mod of mods) {
    const { cablesIn, ...block } = mod as { cablesIn?: [string, string][] } & Record<
      string,
      unknown
    >;
    graph.blocks.push(block);
    graph.cables.push({
      from: { block: prev, port: 'image' },
      to: { block: block.id as string, port: 'image' },
    });
    for (const [axis, port] of cablesIn ?? []) {
      graph.cables.push({
        from: { block: axis, port: 'out' },
        to: { block: block.id as string, port },
      });
    }
    prev = block.id as string;
  }
  graph.blocks.push({ id: 'results', type: 'results', label: 'results' });
  graph.cables.push({
    from: { block: prev, port: 'image' },
    to: { block: 'results', port: 'image' },
  });
  return { ...graph, ...extra } as Graph;
}

const cases: { name: string; graph: Graph; shader: boolean }[] = [
  { name: 'Basic recipe', graph: structuredClone(basic) as Graph, shader: false },
  {
    name: 'Invert on Pixels, manual amount',
    graph: chain([{ id: 'invert1', type: 'invert', label: 'invert1', params: { amount: 0.7 } }]),
    shader: false,
  },
  {
    name: 'Invert on Shader, manual amount',
    graph: chain([
      {
        id: 'invert1',
        type: 'invert',
        label: 'invert1',
        params: { amount: 0.7 },
        settings: { runOn: 'shader' },
      },
    ]),
    shader: true,
  },
  {
    name: 'Four Modifiers, mixed Pixels and Shader, flipped Axis, edited range',
    graph: (() => {
      const graph = chain([
        { id: 'pixelate1', type: 'pixelate', label: 'pixelate1', cablesIn: [['axis1', 'size']] },
        {
          id: 'invert1',
          type: 'invert',
          label: 'invert1',
          settings: { runOn: 'shader' },
          cablesIn: [['axis2', 'amount']],
        },
        { id: 'pixelate2', type: 'pixelate', label: 'pixelate2', params: { size: 3 } },
        { id: 'invert2', type: 'invert', label: 'invert2', cablesIn: [['axis3', 'amount']] },
      ]);
      graph.blocks.splice(
        3,
        0,
        { id: 'axis2', type: 'axis', label: 'axis2', settings: { invert: true } },
        { id: 'axis3', type: 'axis', label: 'axis3', settings: { range: { min: 100, max: 400 } } },
      );
      graph.cables.push(
        { from: { block: 'mouse1', port: 'y' }, to: { block: 'axis2', port: 'in' } },
        { from: { block: 'mouse1', port: 'x' }, to: { block: 'axis3', port: 'in' } },
      );
      return graph;
    })(),
    shader: true,
  },
];

// ---- running both sides ----

/**
 * Moves the mouse over the sketch's canvas and waits until the sketch reports that position.
 * Mouse events can arrive a frame late (or be dropped right after a page loads), so this keeps
 * nudging the mouse until `read` returns exactly [x, y].
 */
async function placeMouse(
  page: Page,
  canvasSelector: string,
  [x, y]: [number, number],
  read: () => Promise<number[]>,
) {
  const canvas = page.locator(canvasSelector).first();
  await expect(canvas).toBeVisible();
  let nudge = 0;
  await expect
    .poll(
      async () => {
        const box = (await canvas.boundingBox())!;
        nudge = nudge === 0 ? 1 : 0; // move away and back, so every try sends a real move
        await page.mouse.move(box.x + x + nudge, box.y + y);
        await page.mouse.move(box.x + x, box.y + y);
        await page.waitForTimeout(50);
        return read();
      },
      { timeout: 10_000 },
    )
    .toEqual([x, y]);
}

/** Last image in the chain (what Results draws), from the engine running in the app. */
async function runEngine(page: Page, graph: Graph, pixels: number[], mouse: [number, number]) {
  await openApp(page);
  await page.evaluate(FAKE_CAMERA);
  await page.evaluate(
    ({ graph, pixels, w, h }) => {
      const c = (window as any).__cookbook;
      c.engine.destroy();
      const host = document.createElement('div');
      host.id = 'test-engine';
      document.body.prepend(host);
      (window as any).installFakeCamera(pixels, w, h);
      const loaded = c.loadGraph(graph, c.registry);
      if (!loaded.ok) throw new Error(loaded.reason);
      c.testEngine = new c.Engine(host, loaded.value, c.registry, {
        canvasWidth: 640,
        canvasHeight: 480,
      });
    },
    { graph, pixels, w: W, h: H },
  );
  await placeMouse(page, '#test-engine canvas', mouse, () =>
    page.evaluate(() => {
      const m = (window as any).__cookbook.testEngine.lastFrame()?.inputValues.get('mouse1');
      return m ? [m.x, m.y] : [];
    }),
  );
  // A few more frames, so every block has run with this mouse position.
  const start = await page.evaluate(() => (window as any).__cookbook.testEngine.stats().frames);
  await expect
    .poll(() => page.evaluate(() => (window as any).__cookbook.testEngine.stats().frames))
    .toBeGreaterThan(start + 3);
  return page.evaluate((graph) => {
    const engine = (window as any).__cookbook.testEngine;
    const last = graph.cables.find((c: any) => c.to.block === 'results')!.from.block;
    const frame = engine.lastFrame();
    const img = frame.images.get(last);
    img.loadPixels();
    const m = frame.inputValues.get('mouse1');
    return { pixels: Array.from(img.pixels as Uint8ClampedArray), mouse: [m.x, m.y] };
  }, graph);
}

/** The `frame` the generated sketch draws, run like the p5.js web editor runs it. */
async function runSketch(page: Page, code: string, pixels: number[], mouse: [number, number]) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.route('http://editor.test/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const bodies: Record<string, [string, string]> = {
      '/index.html': [
        'text/html',
        `<!DOCTYPE html><html><head><meta charset="utf-8" />
         <script src="p5.min.js"></script><script src="fake.js"></script>
         <script>installFakeCamera(${JSON.stringify(pixels)}, ${W}, ${H});</script>
         </head><body><script src="sketch.js"></script></body></html>`,
      ],
      '/p5.min.js': ['text/javascript', P5_MIN],
      '/fake.js': ['text/javascript', FAKE_CAMERA],
      '/sketch.js': ['text/javascript', code],
    };
    const body = bodies[path];
    return body
      ? route.fulfill({ contentType: `${body[0]}; charset=utf-8`, body: body[1] })
      : route.fulfill({ status: 404 });
  });
  await page.goto('http://editor.test/index.html');
  await expect
    .poll(() => page.evaluate('typeof frameCount === "number" ? frameCount : 0'))
    .toBeGreaterThan(1);
  await placeMouse(
    page,
    'canvas',
    mouse,
    async () => (await page.evaluate('[mouseX, mouseY]')) as number[],
  );
  const start = (await page.evaluate('frameCount')) as number;
  await expect.poll(() => page.evaluate('frameCount')).toBeGreaterThan(start + 3);
  const result = (await page.evaluate(
    'noLoop(); frame.loadPixels(); ({ pixels: Array.from(frame.pixels), mouse: [mouseX, mouseY] })',
  )) as { pixels: number[]; mouse: number[] };
  expect(errors).toEqual([]);
  return result;
}

async function stillImages(page: Page): Promise<{ name: string; pixels: number[] }[]> {
  const images = [{ name: 'test pattern', pixels: testPattern() }];
  if (existsSync(PHOTO)) {
    // Center-crop the photo to the working size, like a camera would fill the frame.
    const dataUrl = `data:image/jpeg;base64,${readFileSync(PHOTO).toString('base64')}`;
    await page.goto('/');
    const pixels = await page.evaluate(
      async ({ dataUrl, w, h }) => {
        const img = new Image();
        img.src = dataUrl;
        await img.decode();
        const scale = Math.max(w / img.width, h / img.height);
        const sw = w / scale;
        const sh = h / scale;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, w, h);
        return Array.from(ctx.getImageData(0, 0, w, h).data);
      },
      { dataUrl, w: W, h: H },
    );
    images.push({ name: 'photo', pixels });
  }
  return images;
}

function compare(a: number[], b: number[]) {
  let maxDiff = 0;
  let differing = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs((a[i] ?? 0) - (b[i] ?? 0));
    if (d > 0) differing += 1;
    maxDiff = Math.max(maxDiff, d);
  }
  return { maxDiff, differing };
}

for (const { name, graph, shader } of cases) {
  test(`engine and generated sketch match: ${name}`, async ({ page, context }) => {
    test.setTimeout(120_000);
    const images = await stillImages(page);
    await openApp(page);
    if (shader) test.skip(!(await webGLAvailable(page)), 'This browser has no WebGL');
    const code = await page.evaluate((graph) => {
      const c = (window as any).__cookbook;
      return c.generateSketch(c.loadGraph(graph, c.registry).value, c.registry).code as string;
    }, graph);
    for (const mouse of [
      [480, 120],
      [90, 400],
    ] as [number, number][]) {
      for (const image of images) {
        const engine = await runEngine(page, graph, image.pixels, mouse);
        const sketchPage = await context.newPage();
        const sketch = await runSketch(sketchPage, code, image.pixels, mouse);
        await sketchPage.close();
        const enginePixels = engine.pixels;
        const sketchPixels = sketch.pixels;
        expect(sketch.mouse, `${image.name}: same mouse position on both sides`).toEqual(
          engine.mouse,
        );

        expect(sketchPixels.length, `${image.name}: frame size`).toBe(W * H * 4);
        expect(enginePixels.length, `${image.name}: frame size`).toBe(W * H * 4);
        const { maxDiff, differing } = compare(enginePixels, sketchPixels);
        const limit = shader ? TOLERANCE : 0;
        expect(
          maxDiff,
          `${image.name}, mouse ${mouse}: ${differing} values differ`,
        ).toBeLessThanOrEqual(limit);
        // The result must actually differ from the input, or the test proves nothing.
        expect(
          compare(image.pixels, sketchPixels).differing,
          `${image.name}: changed`,
        ).toBeGreaterThan(0);
      }
    }
  });
}
