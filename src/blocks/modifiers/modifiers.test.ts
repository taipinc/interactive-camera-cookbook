import { compileFunction, plainHelpers } from '../../engine/compile.ts';
import { registry } from '../registry.ts';
import type { ModifierDefinition } from '../types.ts';

const modifiers = Object.values(registry).filter(
  (def): def is ModifierDefinition => def.component === 'modifier',
);

/** A stand-in for p5.Image with the parts pixel functions use. */
function fakeImage(width: number, height: number, fill: (x: number, y: number) => number[]) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) pixels.set(fill(x, y), (x + y * width) * 4);
  }
  return { width, height, pixels, loadPixels() {}, updatePixels() {} };
}

describe.each(modifiers.map((def) => [def.type, def] as const))('%s definition', (_type, def) => {
  it('has at least one implementation', () => {
    expect(def.implementations.pixels ?? def.implementations.shader).toBeDefined();
  });

  it('starts each source with a one-line plain-English comment', () => {
    for (const impl of Object.values(def.implementations)) {
      expect(impl.source.split('\n')[0]).toMatch(/^\/\/ \S/);
    }
  });

  it('pixel function takes the image plus each parameter in order', () => {
    const impl = def.implementations.pixels;
    if (!impl) return;
    const fn = compileFunction(impl.source, impl.functionName, plainHelpers);
    expect(fn.length).toBe(1 + def.params.length);
  });

  it('shader reads each parameter as a uniform with the same name', () => {
    const impl = def.implementations.shader;
    if (!impl) return;
    expect(impl.source).toMatch(new RegExp(`function\\s+${impl.functionName}\\s*\\(\\)`));
    for (const param of def.params) {
      expect(impl.source).toMatch(new RegExp(`let ${param.id} = uniformFloat\\(\\);`));
    }
  });

  it('parameter defaults sit inside their ranges', () => {
    for (const param of def.params) {
      expect(param.default).toBeGreaterThanOrEqual(param.min);
      expect(param.default).toBeLessThanOrEqual(param.max);
    }
  });
});

describe('pixel functions', () => {
  const run = (type: string, img: ReturnType<typeof fakeImage>, ...args: number[]) => {
    const impl = (registry[type] as ModifierDefinition).implementations.pixels!;
    compileFunction(impl.source, impl.functionName, plainHelpers)(img, ...args);
  };

  it('pixelate size 1 leaves the image unchanged', () => {
    const img = fakeImage(5, 4, (x, y) => [x * 10, y * 10, 7, 255]);
    const before = img.pixels.slice();
    run('pixelate', img, 1);
    expect(img.pixels).toEqual(before);
  });

  it('pixelate copies each block from its top-left pixel, including partial edge blocks', () => {
    const img = fakeImage(5, 3, (x, y) => [x, y, x + y, 255]);
    run('pixelate', img, 2);
    const at = (x: number, y: number) =>
      Array.from(img.pixels.slice((x + y * 5) * 4, (x + y * 5) * 4 + 3));
    expect(at(1, 1)).toEqual([0, 0, 0]);
    expect(at(3, 0)).toEqual([2, 0, 2]);
    expect(at(4, 2)).toEqual([4, 2, 6]); // edge block, 1×1
  });

  it('invert amount 1 flips colors and keeps alpha', () => {
    const img = fakeImage(2, 1, () => [200, 50, 10, 128]);
    run('invert', img, 1);
    expect(Array.from(img.pixels.slice(0, 4))).toEqual([55, 205, 245, 128]);
  });

  it('invert amount 0 changes nothing, 0.5 lands halfway', () => {
    const img = fakeImage(1, 1, () => [200, 50, 10, 255]);
    run('invert', img, 0);
    expect(Array.from(img.pixels)).toEqual([200, 50, 10, 255]);
    run('invert', img, 0.5);
    expect(Array.from(img.pixels)).toEqual([128, 128, 128, 255]);
  });
});

describe('compileFunction', () => {
  it('refuses source that does not declare the named function', () => {
    expect(() => compileFunction('function other() {}', 'pixelate', plainHelpers)).toThrow();
  });
});
