import { test, expect } from '@playwright/test';
import { FAKE_CAMERA, hook, openApp, softwareGL, webGLAvailable } from './helpers.ts';

// Timing test. It runs in its own Playwright projects after every other test has finished
// (see playwright.config.ts), so parallel tests don't compete with it for the CPU and GPU.

test('two or more Shader steps in a row run faster than the same chain on Pixels', async ({
  page,
}) => {
  await openApp(page);
  test.skip(!(await webGLAvailable(page)), 'This browser has no WebGL');
  // A software "GPU" runs shaders on the CPU, so speed says nothing about real graphics cards.
  const software = await softwareGL(page);
  test.skip(software !== null, `Software WebGL (${software})`);
  await page.evaluate(FAKE_CAMERA);
  const W = 320;
  const H = 240;
  const chainOn = (runOn: string) => ({
    schemaVersion: 1,
    settings: { workingWidth: W, workingHeight: H },
    blocks: [
      { id: 'webcam1', type: 'webcam', label: 'webcam1' },
      ...[1, 2, 3, 4].map((n) => ({
        id: `invert${n}`,
        type: 'invert',
        label: `invert${n}`,
        params: { amount: 0.8 },
        settings: { runOn },
      })),
      { id: 'results', type: 'results', label: 'results' },
    ],
    cables: ['webcam1', 'invert1', 'invert2', 'invert3', 'invert4'].map((from, i, all) => ({
      from: { block: from, port: 'image' },
      to: { block: all[i + 1] ?? 'results', port: 'image' },
    })),
  });

  const measure = async (runOn: string) => {
    await page.evaluate(
      ({ graph, W, H }) => {
        const c = (window as any).__cookbook;
        c.testEngine?.destroy();
        document.getElementById('test-engine')?.remove();
        const host = document.createElement('div');
        host.id = 'test-engine';
        document.body.prepend(host);
        const pixels: number[] = [];
        for (let i = 0; i < W * H; i++) pixels.push(i % 256, (i >> 8) % 256, 128, 255);
        (window as any).installFakeCamera(pixels, W, H);
        const loaded = c.loadGraph(graph, c.registry);
        if (!loaded.ok) throw new Error(loaded.reason);
        c.testEngine = new c.Engine(host, loaded.value, c.registry, {
          canvasWidth: 640,
          canvasHeight: 480,
        });
      },
      { graph: chainOn(runOn), W, H },
    );
    await expect.poll(() => hook(page, 'return c.testEngine.stats().frames;')).toBeGreaterThan(90);
    return (await hook(
      page,
      'const f = c.testEngine.lastFrame(); return { ms: c.testEngine.stats().frameMs, transfers: f.transfers };',
    )) as { ms: number; transfers: { up: number; down: number } };
  };

  // Alternate a few times and take each side's best, so other load on the machine (like
  // tests running in parallel) affects both sides alike.
  const runs: Record<string, { ms: number; transfers: { up: number; down: number } }[]> = {
    pixels: [],
    shader: [],
  };
  for (let round = 0; round < 3; round++) {
    for (const runOn of ['pixels', 'shader']) runs[runOn]!.push(await measure(runOn));
  }
  const best = (side: string) => runs[side]!.reduce((a, b) => (a.ms <= b.ms ? a : b));
  const pixels = best('pixels');
  const shader = best('shader');
  console.log(
    `4 Inverts at ${W}x${H}: Pixels ${pixels.ms.toFixed(2)} ms, Shader ${shader.ms.toFixed(2)} ms`,
  );
  expect(pixels.transfers).toEqual({ up: 0, down: 0 });
  expect(shader.transfers).toEqual({ up: 1, down: 0 }); // up once; Results draws from the GPU
  expect(shader.ms).toBeLessThan(pixels.ms);
});

test('four Modifiers on Pixels at 160 by 120 leave time for 30 frames a second', async ({
  page,
}) => {
  await openApp(page);
  await page.evaluate(FAKE_CAMERA);
  // A typical chain, including a blur (the heaviest kind), at default settings.
  const mods = [
    { type: 'brightnessContrast' },
    { type: 'posterize' },
    { type: 'mirror' },
    { type: 'blur', settings: { variant: 'gaussian' } },
  ];
  await page.evaluate((mods) => {
    const c = (window as any).__cookbook;
    c.engine.destroy();
    const host = document.createElement('div');
    host.id = 'test-engine';
    document.body.prepend(host);
    const pixels: number[] = [];
    for (let i = 0; i < 160 * 120; i++) pixels.push(i % 256, (i >> 8) % 256, (i * 7) % 256, 255);
    (window as any).installFakeCamera(pixels, 160, 120);
    const ids = ['webcam1', ...mods.map((_m, i) => `mod${i + 1}`), 'results'];
    const graph = {
      schemaVersion: 1,
      settings: { workingWidth: 160, workingHeight: 120 },
      blocks: [
        { id: 'webcam1', type: 'webcam', label: 'webcam1' },
        ...mods.map((m, i) => ({ id: `mod${i + 1}`, label: `mod${i + 1}`, ...m })),
        { id: 'results', type: 'results', label: 'results' },
      ],
      cables: ids.slice(1).map((to, i) => ({
        from: { block: ids[i], port: 'image' },
        to: { block: to, port: 'image' },
      })),
    };
    c.testEngine = new c.Engine(host, c.loadGraph(graph, c.registry).value, c.registry, {
      canvasWidth: 640,
      canvasHeight: 480,
    });
  }, mods);
  await expect.poll(() => hook(page, 'return c.testEngine.stats().frames;')).toBeGreaterThan(90);
  // The work each frame (an average), against the 33 ms a 30 fps frame allows.
  const ms = (await hook(page, 'return c.testEngine.stats().frameMs;')) as number;
  expect(ms).toBeLessThan(33);
  expect(await hook(page, 'return c.testEngine.stats().fps;')).toBeGreaterThan(30);
});
