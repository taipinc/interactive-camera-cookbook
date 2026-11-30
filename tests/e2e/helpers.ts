import { expect, type Page } from '@playwright/test';

/** The app's test hook (window.__cookbook). */
export const hook = (page: Page, fn: string) =>
  page.evaluate(`(() => { const c = window.__cookbook; ${fn} })()`);

export async function openApp(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/');
  await expect(page.getByTestId('preview').locator('canvas').first()).toBeVisible();
  await expect.poll(() => hook(page, 'return Boolean(c && c.engine);')).toBe(true);
  return errors;
}

export async function webGLAvailable(page: Page): Promise<boolean> {
  return (await hook(page, 'return c.engine.shaderAvailable();')) as boolean;
}

/** The WebGL renderer's name, e.g. "Apple GPU", or a software one like SwiftShader. */
export async function softwareGL(page: Page): Promise<string | null> {
  const name = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return '';
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  });
  return /swiftshader|llvmpipe|softpipe|software/i.test(name) ? name : null;
}

export const card = (page: Page, id: string) => page.locator(`[data-block="${id}"]`);

export async function addBlock(page: Page, column: string, name: string) {
  await page.getByRole('button', { name: `Add to ${column}` }).click();
  await page.getByRole('menuitem', { name: new RegExp(`^${name}`) }).click();
}

export const panel = (page: Page) => page.getByRole('complementary', { name: 'Properties' });

export async function generatedCode(page: Page): Promise<string> {
  const toggle = page.getByRole('button', { name: /^(Show|Hide) code$/ });
  if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click();
  return (await page.getByTestId('code').textContent()) ?? '';
}

/** Installs a fake camera on p5: createCapture returns an object serving the still image. */
export const FAKE_CAMERA = `
window.installFakeCamera = function (pixels, w, h) {
  p5.prototype.createCapture = function () {
    var inst = this;
    var still = null;
    var options = Array.prototype.find.call(arguments, function (a) { return a && typeof a === 'object' && 'flipped' in a; });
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

/** Gradients, hard edges, a checkerboard and pure color patches. */
export function testPattern(W = 160, H = 120): number[] {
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
