import { test, expect, type Page } from '@playwright/test';
import { FAKE_CAMERA, openApp, testPattern, webGLAvailable } from './helpers.ts';

// SPEC "Consistency check": for a Modifier with both implementations, Pixels and Shader run on
// the same image and must agree within the GPU rounding tolerance. Every kind of every
// Modifier is checked, with parameters away from their defaults.

const TOLERANCE = 2;

/** Each kind of each Modifier, with parameter values that make it do something visible. */
const kinds: { type: string; variant?: string; params: Record<string, number> }[] = [
  { type: 'brightnessContrast', params: { brightness: 0.15, contrast: 1.7 } },
  { type: 'invert', params: { amount: 0.8 } },
  { type: 'threshold', params: { level: 0.43 } },
  { type: 'posterize', params: { levels: 4 } },
  { type: 'colorChannels', params: { red: 1.6, green: 0.5, blue: 1.2 } },
  { type: 'pixelate', params: { size: 7 } },
  { type: 'mirror', variant: 'left', params: { position: 0.4 } },
  { type: 'mirror', variant: 'right', params: { position: 0.65 } },
  { type: 'mirror', variant: 'top', params: { position: 0.3 } },
  { type: 'mirror', variant: 'bottom', params: { position: 0.55 } },
  { type: 'shift', params: { across: 0.3, down: 0.6 } },
  { type: 'blur', variant: 'box', params: { radius: 4 } },
  { type: 'blur', variant: 'gaussian', params: { radius: 6 } },
  { type: 'blur', variant: 'motion', params: { trail: 15, angle: 35 } },
  { type: 'blur', variant: 'zoom', params: { amount: 0.6, centerX: 0.3, centerY: 0.6 } },
];

/** Runs one Modifier on the test pattern in a test engine; returns the output pixels. */
async function run(page: Page, kind: (typeof kinds)[number], runOn: 'pixels' | 'shader') {
  await page.evaluate(
    ({ kind, runOn, pixels }) => {
      const c = (window as any).__cookbook;
      c.testEngine?.destroy();
      document.getElementById('test-engine')?.remove();
      const host = document.createElement('div');
      host.id = 'test-engine';
      document.body.prepend(host);
      (window as any).installFakeCamera(pixels, 160, 120);
      const graph = {
        schemaVersion: 1,
        settings: { workingWidth: 160, workingHeight: 120 },
        blocks: [
          { id: 'webcam1', type: 'webcam', label: 'webcam1' },
          {
            id: 'mod1',
            type: kind.type,
            label: 'mod1',
            params: kind.params,
            settings: { runOn, ...(kind.variant ? { variant: kind.variant } : {}) },
          },
          { id: 'results', type: 'results', label: 'results' },
        ],
        cables: [
          { from: { block: 'webcam1', port: 'image' }, to: { block: 'mod1', port: 'image' } },
          { from: { block: 'mod1', port: 'image' }, to: { block: 'results', port: 'image' } },
        ],
      };
      const loaded = c.loadGraph(graph, c.registry);
      if (!loaded.ok) throw new Error(loaded.reason);
      c.testEngine = new c.Engine(host, loaded.value, c.registry, {
        canvasWidth: 320,
        canvasHeight: 240,
      });
    },
    { kind, runOn, pixels: testPattern() },
  );
  await expect
    .poll(() => page.evaluate(() => (window as any).__cookbook.testEngine.stats().frames))
    .toBeGreaterThan(3);
  return page.evaluate(() => {
    const engine = (window as any).__cookbook.testEngine;
    const img = engine.readImage('mod1');
    img.loadPixels();
    return Array.from(img.pixels as Uint8ClampedArray);
  });
}

for (const kind of kinds) {
  const name = kind.variant ? `${kind.type} (${kind.variant})` : kind.type;
  test(`Pixels and Shader agree: ${name}`, async ({ page }) => {
    const errors = await openApp(page);
    test.skip(!(await webGLAvailable(page)), 'This browser has no WebGL');
    await page.evaluate(FAKE_CAMERA);
    const pixels = await run(page, kind, 'pixels');
    const shader = await run(page, kind, 'shader');
    expect(errors).toEqual([]);
    expect(pixels).toHaveLength(160 * 120 * 4);
    expect(shader).toHaveLength(160 * 120 * 4);
    const input = testPattern();
    let changed = 0;
    let worst = 0;
    let where = -1;
    for (let i = 0; i < pixels.length; i++) {
      if (pixels[i] !== input[i]) changed += 1;
      const d = Math.abs(pixels[i]! - shader[i]!);
      if (d > worst) [worst, where] = [d, i];
    }
    expect(changed, 'the effect changes the image').toBeGreaterThan(0);
    const px = where >> 2;
    expect(
      worst,
      `largest difference at x ${px % 160}, y ${Math.floor(px / 160)}: pixels ${pixels.slice(where - (where % 4), where - (where % 4) + 3)} shader ${shader.slice(where - (where % 4), where - (where % 4) + 3)}`,
    ).toBeLessThanOrEqual(TOLERANCE);
  });
}
