import { test, expect, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import basic from '../../src/recipes/basic.json' with { type: 'json' };
import pulse from '../../src/recipes/pulse.json' with { type: 'json' };
import keySwitch from '../../src/recipes/keySwitch.json' with { type: 'json' };
import twoAxes from '../../src/recipes/twoAxes.json' with { type: 'json' };
import sliderButton from '../../src/recipes/sliderButton.json' with { type: 'json' };
import { FAKE_CAMERA, openApp, testPattern, webGLAvailable } from './helpers.ts';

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

interface Graph {
  schemaVersion: number;
  settings: { workingWidth: number; workingHeight: number };
  blocks: any[];
  cables: { from: { block: string; port: string }; to: { block: string; port: string } }[];
}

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

/** What a case needs besides the graph: files the sketch loads, keys held down. */
interface Extras {
  /** Files by name; a feed whose `fileName` matches gets the file in the engine. */
  files?: Record<string, 'image' | 'video'>;
  keys?: string[];
  browsers?: string[];
  /** Allowed difference per channel, when the input itself varies (video frames). */
  tolerance?: number;
}

/** Both sides see the same clock (`millis()`), for blocks that change with time. */
const FIXED_TIME = 'p5.prototype.millis = function () { return 2600; };';

type Block = Record<string, unknown>;

/** Adds an Axis reading `input.port`, with settings. */
function withAxis(graph: Graph, id: string, input: string, port: string, settings: Block = {}) {
  graph.blocks.splice(graph.blocks.length - 1, 0, { id, type: 'axis', label: id, settings });
  graph.cables.push({ from: { block: input, port }, to: { block: id, port: 'in' } });
  return graph;
}

/** Puts another Feed in place of the webcam. */
function withFeed(graph: Graph, feed: Block) {
  graph.blocks = graph.blocks.map((b) => (b.id === 'webcam1' ? feed : b));
  for (const cable of graph.cables) {
    if (cable.from.block === 'webcam1') cable.from.block = feed.id as string;
  }
  return graph;
}

function withBlock(graph: Graph, block: Block) {
  graph.blocks.splice(1, 0, block);
  return graph;
}

const cases: { name: string; graph: Graph; shader: boolean; extras?: Extras }[] = [
  // Every recipe (SPEC: "For every recipe, an automated test runs the generated sketch and the
  // engine…"). Keep this list in step with src/recipes/index.ts.
  ...(
    [
      ['Basic', basic],
      ['Pulse', pulse],
      ['Key switch', keySwitch],
      ['Two axes', twoAxes],
      ['Slider and button', sliderButton],
    ] as const
  ).map(([name, graph]) => ({
    name: `${name} recipe`,
    graph: structuredClone(graph) as Graph,
    shader: false,
  })),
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
    name: 'Pixelate, then two Inverts in a row on Shader (stay on the GPU)',
    graph: chain([
      { id: 'pixelate1', type: 'pixelate', label: 'pixelate1', cablesIn: [['axis1', 'size']] },
      {
        id: 'invert1',
        type: 'invert',
        label: 'invert1',
        params: { amount: 0.3 },
        settings: { runOn: 'shader' },
      },
      {
        id: 'invert2',
        type: 'invert',
        label: 'invert2',
        params: { amount: 0.6 },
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
  {
    name: 'Brightness and contrast, color channels, posterize and shift on Pixels; curved, stepped Axis',
    graph: withAxis(
      chain([
        {
          id: 'brightnessContrast1',
          type: 'brightnessContrast',
          label: 'brightnessContrast1',
          params: { brightness: 0.05 },
          cablesIn: [['axis1', 'contrast']],
        },
        { id: 'colorChannels1', type: 'colorChannels', label: 'colorChannels1' },
        { id: 'posterize1', type: 'posterize', label: 'posterize1', params: { levels: 5 } },
        { id: 'shift1', type: 'shift', label: 'shift1', cablesIn: [['axis2', 'across']] },
      ]),
      'axis2',
      'mouse1',
      'y',
      { curve: 'easeIn', steps: 4 },
    ),
    shader: false,
  },
  {
    name: 'Mirror, motion blur and threshold on Pixels; smoothed, flipped Axis',
    graph: withAxis(
      chain([
        {
          id: 'mirror1',
          type: 'mirror',
          label: 'mirror1',
          settings: { variant: 'right' },
          cablesIn: [['axis1', 'position']],
        },
        {
          id: 'blur1',
          type: 'blur',
          label: 'blur1',
          settings: { variant: 'motion' },
          cablesIn: [['axis2', 'angle']],
        },
        { id: 'threshold1', type: 'threshold', label: 'threshold1', params: { level: 0.45 } },
      ]),
      'axis2',
      'mouse1',
      'y',
      { smoothing: 0.5, invert: true, curve: 'easeOut' },
    ),
    shader: false,
  },
  {
    name: 'Every kind of blur in a row on Shader, from the back camera',
    graph: (() => {
      const graph = chain([
        {
          id: 'blur1',
          type: 'blur',
          label: 'blur1',
          params: { radius: 2 },
          settings: { runOn: 'shader', variant: 'box' },
        },
        {
          id: 'blur2',
          type: 'blur',
          label: 'blur2',
          settings: { runOn: 'shader', variant: 'zoom' },
          cablesIn: [['axis1', 'centerX']],
        },
        {
          id: 'blur3',
          type: 'blur',
          label: 'blur3',
          params: { radius: 2 },
          settings: { runOn: 'shader', variant: 'gaussian' },
        },
        {
          id: 'blur4',
          type: 'blur',
          label: 'blur4',
          params: { trail: 6, angle: 70 },
          settings: { runOn: 'shader', variant: 'motion' },
        },
      ]);
      graph.blocks[0] = { ...graph.blocks[0], settings: { camera: 'back' } };
      return graph;
    })(),
    shader: true,
  },
  {
    name: 'Mirror on Shader, posterize on Pixels, color channels, threshold and pixelate on Shader',
    graph: chain([
      {
        id: 'mirror1',
        type: 'mirror',
        label: 'mirror1',
        settings: { variant: 'top', runOn: 'shader' },
        cablesIn: [['axis1', 'position']],
      },
      { id: 'posterize1', type: 'posterize', label: 'posterize1' },
      {
        id: 'colorChannels1',
        type: 'colorChannels',
        label: 'colorChannels1',
        settings: { runOn: 'shader' },
      },
      {
        id: 'pixelate1',
        type: 'pixelate',
        label: 'pixelate1',
        params: { size: 4 },
        settings: { runOn: 'shader' },
      },
    ]),
    shader: true,
  },
  {
    name: 'Keyboard, slider and button through Axes (keys held down)',
    graph: (() => {
      let graph = chain([
        { id: 'invert1', type: 'invert', label: 'invert1', cablesIn: [['axis2', 'amount']] },
        { id: 'shift1', type: 'shift', label: 'shift1', cablesIn: [['axis3', 'across']] },
        {
          id: 'brightnessContrast1',
          type: 'brightnessContrast',
          label: 'brightnessContrast1',
          cablesIn: [
            ['axis4', 'brightness'],
            ['axis5', 'contrast'],
          ],
        },
      ]);
      graph = withBlock(graph, { id: 'keys1', type: 'keyboard', label: 'keys1' });
      graph = withBlock(graph, { id: 'slider1', type: 'slider', label: 'slider1' });
      graph = withBlock(graph, { id: 'button1', type: 'button', label: 'button1' });
      graph = withAxis(graph, 'axis2', 'keys1', 'pressed', { invert: true });
      graph = withAxis(graph, 'axis3', 'keys1', 'leftRight');
      graph = withAxis(graph, 'axis4', 'slider1', 'value');
      return withAxis(graph, 'axis5', 'button1', 'pressed', { invert: true });
    })(),
    shader: false,
    extras: { keys: ['a', 'ArrowRight'] },
  },
  {
    name: 'Image file feed',
    graph: withFeed(
      chain([
        { id: 'invert1', type: 'invert', label: 'invert1', cablesIn: [['axis1', 'amount']] },
        { id: 'mirror1', type: 'mirror', label: 'mirror1', settings: { variant: 'bottom' } },
      ]),
      { id: 'photo1', type: 'imageFile', label: 'photo1', settings: { fileName: 'pattern.png' } },
    ),
    shader: false,
    extras: { files: { 'pattern.png': 'image' } },
  },
  {
    name: 'Video file feed',
    graph: withFeed(
      chain([
        { id: 'pixelate1', type: 'pixelate', label: 'pixelate1', cablesIn: [['axis1', 'size']] },
      ]),
      {
        id: 'clip1',
        type: 'videoFile',
        label: 'clip1',
        settings: { fileName: 'pattern.webm', speed: 0.5 },
      },
    ),
    shader: false,
    // Chromium records the test video itself (WebKit can't record WebM).
    // Lossy video frames of a still picture still vary by 1 over time, and the two sides
    // can't read the very same frame.
    extras: { files: { 'pattern.webm': 'video' }, browsers: ['chromium'], tolerance: 2 },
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
async function runEngine(
  page: Page,
  graph: Graph,
  pixels: number[],
  mouse: [number, number],
  files: Files,
  keys: string[],
) {
  await openApp(page);
  await page.evaluate(FAKE_CAMERA);
  await page.evaluate(FIXED_TIME);
  await page.evaluate(
    async ({ graph, pixels, w, h, files }) => {
      const c = (window as any).__cookbook;
      c.engine.destroy();
      const host = document.createElement('div');
      host.id = 'test-engine';
      document.body.prepend(host);
      (window as any).installFakeCamera(pixels, w, h);
      const loaded = c.loadGraph(graph, c.registry);
      if (!loaded.ok) throw new Error(loaded.reason);
      // Feeds showing a file get it, as if chosen in the properties panel.
      for (const block of graph.blocks) {
        const file = files[block.settings?.fileName];
        if (!file) continue;
        const bytes = Uint8Array.from(atob(file.base64), (ch) => ch.charCodeAt(0));
        c.setMediaFile(block.id, new Blob([bytes], { type: file.type }), block.settings.fileName);
      }
      c.testEngine = new c.Engine(host, loaded.value, c.registry, {
        canvasWidth: 640,
        canvasHeight: 480,
      });
    },
    { graph, pixels, w: W, h: H, files },
  );
  const last = graph.cables.find((c) => c.to.block === 'results')!.from.block;
  // Files load asynchronously: wait for the first picture to reach the end of the chain.
  await expect
    .poll(
      () =>
        page.evaluate(
          (last) => Boolean((window as any).__cookbook.testEngine.readImage(last)),
          last,
        ),
      { timeout: 10_000 },
    )
    .toBe(true);
  await placeMouse(page, '#test-engine canvas', mouse, () =>
    // The engine's own p5 mouse, so graphs without a Mouse block are placed the same way.
    page.evaluate(() => {
      const p = (window as any).__cookbook.testEngine.instance;
      return [p.mouseX, p.mouseY];
    }),
  );
  for (const key of keys) await page.keyboard.down(key);
  // More frames, so every block has run with this mouse position and smoothing has settled.
  const start = await page.evaluate(() => (window as any).__cookbook.testEngine.stats().frames);
  await expect
    .poll(() => page.evaluate(() => (window as any).__cookbook.testEngine.stats().frames))
    .toBeGreaterThan(start + 40);
  const result = await page.evaluate((graph) => {
    const engine = (window as any).__cookbook.testEngine;
    const last = graph.cables.find((c: any) => c.to.block === 'results')!.from.block;
    const img = engine.readImage(last); // brings a GPU-only image back to the CPU
    img.loadPixels();
    const p = engine.instance;
    return { pixels: Array.from(img.pixels as Uint8ClampedArray), mouse: [p.mouseX, p.mouseY] };
  }, graph);
  for (const key of keys) await page.keyboard.up(key);
  return result;
}

/** The `frame` the generated sketch draws, run like the p5.js web editor runs it. */
async function runSketch(
  page: Page,
  code: string,
  pixels: number[],
  mouse: [number, number],
  files: Files,
  keys: string[],
) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.route('http://editor.test/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const bodies: Record<string, [string, string]> = {
      '/index.html': [
        'text/html',
        `<!DOCTYPE html><html><head><meta charset="utf-8" />
         <script src="p5.min.js"></script><script src="fake.js"></script>
         <script>installFakeCamera(${JSON.stringify(pixels)}, ${W}, ${H}); ${FIXED_TIME}</script>
         </head><body><script src="sketch.js"></script></body></html>`,
      ],
      '/p5.min.js': ['text/javascript', P5_MIN],
      '/fake.js': ['text/javascript', FAKE_CAMERA],
      '/sketch.js': ['text/javascript', code],
    };
    const file = files[path.slice(1)];
    if (file) {
      return route.fulfill({ contentType: file.type, body: Buffer.from(file.base64, 'base64') });
    }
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
  for (const key of keys) await page.keyboard.down(key);
  // GPU textures held by the sketch must not grow frame after frame (p5 keeps one per image).
  const textures = "typeof gpu === 'undefined' ? 0 : gpu._renderer.textures.size";
  const start = (await page.evaluate('frameCount')) as number;
  await expect.poll(() => page.evaluate('frameCount')).toBeGreaterThan(start + 3);
  const texturesBefore = await page.evaluate(textures);
  await expect.poll(() => page.evaluate('frameCount')).toBeGreaterThan(start + 20);
  expect(await page.evaluate(textures), 'GPU textures stay the same').toBe(texturesBefore);
  const result = (await page.evaluate(
    'noLoop(); frame.loadPixels(); ({ pixels: Array.from(frame.pixels), mouse: [mouseX, mouseY] })',
  )) as { pixels: number[]; mouse: number[] };
  for (const key of keys) await page.keyboard.up(key);
  expect(errors).toEqual([]);
  return result;
}

type Files = Record<string, { base64: string; type: string }>;

/** Makes the files a case needs from the still image: a PNG, or a short WebM video of it. */
async function makeFiles(page: Page, wanted: Extras['files'], pixels: number[]): Promise<Files> {
  const files: Files = {};
  for (const [name, kind] of Object.entries(wanted ?? {})) {
    files[name] = await page.evaluate(
      async ({ kind, pixels, w, h }) => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d')!;
        ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0);
        const toBase64 = async (blob: Blob) => {
          const bytes = new Uint8Array(await blob.arrayBuffer());
          let text = '';
          for (const byte of bytes) text += String.fromCharCode(byte);
          return btoa(text);
        };
        if (kind === 'image') {
          const blob = await new Promise<Blob>((done) =>
            canvas.toBlob((b) => done(b!), 'image/png'),
          );
          return { base64: await toBase64(blob), type: 'image/png' };
        }
        // A still picture recorded as video, at a high bitrate: every frame looks the same.
        const stream = canvas.captureStream(30);
        const recorder = new MediaRecorder(stream, {
          mimeType: 'video/webm',
          videoBitsPerSecond: 20_000_000,
        });
        const chunks: Blob[] = [];
        recorder.ondataavailable = (e) => chunks.push(e.data);
        const stopped = new Promise((done) => (recorder.onstop = done));
        recorder.start();
        const started = performance.now();
        while (performance.now() - started < 1500) {
          ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0);
          await new Promise((r) => requestAnimationFrame(r));
        }
        recorder.stop();
        await stopped;
        return {
          base64: await toBase64(new Blob(chunks, { type: 'video/webm' })),
          type: 'video/webm',
        };
      },
      { kind, pixels, w: W, h: H },
    );
  }
  return files;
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

for (const { name, graph, shader, extras = {} } of cases) {
  test(`engine and generated sketch match: ${name}`, async ({ page, context, browserName }) => {
    test.skip(Boolean(extras.browsers && !extras.browsers.includes(browserName)), 'Not here');
    test.setTimeout(180_000);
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
        await openApp(page);
        const files = await makeFiles(page, extras.files, image.pixels);
        const keys = extras.keys ?? [];
        const engine = await runEngine(page, graph, image.pixels, mouse, files, keys);
        const sketchPage = await context.newPage();
        const sketch = await runSketch(sketchPage, code, image.pixels, mouse, files, keys);
        await sketchPage.close();
        const enginePixels = engine.pixels;
        const sketchPixels = sketch.pixels;
        expect(sketch.mouse, `${image.name}: same mouse position on both sides`).toEqual(
          engine.mouse,
        );

        expect(sketchPixels.length, `${image.name}: frame size`).toBe(W * H * 4);
        expect(enginePixels.length, `${image.name}: frame size`).toBe(W * H * 4);
        const { maxDiff, differing } = compare(enginePixels, sketchPixels);
        const limit = Math.max(shader ? TOLERANCE : 0, extras.tolerance ?? 0);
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
