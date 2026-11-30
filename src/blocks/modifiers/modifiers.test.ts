import { compileFunction, plainHelpers } from '../../engine/compile.ts';
import { registry } from '../registry.ts';
import { allImplementations, type ModifierDefinition } from '../types.ts';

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

const implementationSets = modifiers.flatMap((def) =>
  allImplementations(def).map((set) => [`${def.type} ${set.id}`, def, set] as const),
);

describe.each(implementationSets)('%s', (_name, def, { implementations, params }) => {
  it('has both a Pixels and a Shader implementation', () => {
    expect(implementations.pixels).toBeDefined();
    expect(implementations.shader).toBeDefined();
  });

  it('starts each source with a one-line plain-English comment', () => {
    for (const impl of Object.values(implementations)) {
      expect(impl.source.split('\n')[0]).toMatch(/^\/\/ \S/);
    }
  });

  it('pixel function takes the image plus each parameter in order', () => {
    const impl = implementations.pixels!;
    const fn = compileFunction(impl.source, impl.functionName, plainHelpers);
    expect(fn.length).toBe(1 + params.length);
    const declared = impl.source.match(/function \w+\(([^)]*)\)/)![1]!.split(/,\s*/);
    expect(declared.slice(1)).toEqual(params.map((p) => p.id));
  });

  it('shader reads each parameter as a uniform with the same name, in order', () => {
    const impl = implementations.shader!;
    expect(impl.source).toMatch(new RegExp(`function\\s+${impl.functionName}\\s*\\(\\)`));
    const uniforms = [...impl.source.matchAll(/let (\w+) = uniformFloat\(\);/g)].map((m) => m[1]);
    expect(uniforms).toEqual(params.map((p) => p.id));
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
    const [kindType, kind] = type.split(' ');
    const sets = allImplementations(registry[kindType!] as ModifierDefinition);
    const impl = (sets.find((set) => set.id === kind) ?? sets[0])!.implementations.pixels!;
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

describe('new pixel functions', () => {
  const run = (type: string, img: ReturnType<typeof fakeImage>, ...args: number[]) => {
    const [kindType, kind] = type.split(' ');
    const sets = allImplementations(registry[kindType!] as ModifierDefinition);
    const impl = (sets.find((set) => set.id === kind) ?? sets[0])!.implementations.pixels!;
    compileFunction(impl.source, impl.functionName, plainHelpers)(img, ...args);
  };
  const at = (img: ReturnType<typeof fakeImage>, x: number, y: number) =>
    Array.from(img.pixels.slice((x + y * img.width) * 4, (x + y * img.width) * 4 + 3));
  const flat = (v: number) => () => [v, v, v, 255];

  it('brightness and contrast: 0 and 1 change nothing; contrast spreads from middle gray', () => {
    const img = fakeImage(2, 1, (x) => [x ? 200 : 50, 100, 150, 255]);
    run('brightnessContrast', img, 0, 1);
    expect(at(img, 0, 0)).toEqual([50, 100, 150]);
    run('brightnessContrast', img, 0, 2);
    // 200 → 272.5 is clamped; 72.5 and 172.5 round to even, as pixels arrays do.
    expect(at(img, 1, 0)).toEqual([255, 72, 172]);
  });

  it('threshold splits at the level', () => {
    const img = fakeImage(2, 1, (x) => (x ? [200, 200, 200, 255] : [60, 60, 60, 255]));
    run('threshold', img, 0.5);
    expect([at(img, 0, 0), at(img, 1, 0)]).toEqual([
      [0, 0, 0],
      [255, 255, 255],
    ]);
  });

  it('posterize with 2 levels gives only 0 or 255', () => {
    const img = fakeImage(4, 1, (x) => [x * 80, 255 - x * 80, 127, 255]);
    run('posterize', img, 2);
    for (const v of Array.from(img.pixels)) expect([0, 255]).toContain(v);
  });

  it('color channels scales each channel', () => {
    const img = fakeImage(1, 1, () => [100, 100, 100, 255]);
    run('colorChannels', img, 2, 1, 0);
    expect(at(img, 0, 0)).toEqual([200, 100, 0]);
  });

  it('shift wraps around', () => {
    const img = fakeImage(4, 1, (x) => [x, 0, 0, 255]);
    run('shift', img, 0.25, 0);
    expect([0, 1, 2, 3].map((x) => at(img, x, 0)[0])).toEqual([3, 0, 1, 2]);
  });

  it('mirror left onto right reflects at the line', () => {
    const img = fakeImage(4, 1, (x) => [x, 0, 0, 255]);
    run('mirror left', img, 0.5);
    expect([0, 1, 2, 3].map((x) => at(img, x, 0)[0])).toEqual([0, 1, 1, 0]);
    const top = fakeImage(1, 4, (_x, y) => [y, 0, 0, 255]);
    run('mirror bottom', top, 0.5);
    expect([0, 1, 2, 3].map((y) => at(top, 0, y)[0])).toEqual([3, 2, 2, 3]);
  });

  it('every blur leaves a flat image flat', () => {
    for (const [kind, args] of [
      ['box', [3]],
      ['gaussian', [4]],
      ['motion', [9, 30]],
      ['zoom', [0.5, 0.3, 0.6]],
    ] as const) {
      const img = fakeImage(9, 7, flat(90));
      run(`blur ${kind}`, img, ...args);
      for (let i = 0; i < img.pixels.length; i += 4) expect(img.pixels[i]).toBe(90);
    }
  });

  it('box blur averages a single bright pixel over the square', () => {
    const img = fakeImage(5, 5, (x, y) => (x === 2 && y === 2 ? [225, 0, 0, 255] : [0, 0, 0, 255]));
    run('blur box', img, 1);
    expect(at(img, 1, 1)[0]).toBe(25);
    expect(at(img, 0, 0)[0]).toBe(0);
  });
});

describe('compileFunction', () => {
  it('refuses source that does not declare the named function', () => {
    expect(() => compileFunction('function other() {}', 'pixelate', plainHelpers)).toThrow();
  });
});
