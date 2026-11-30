import { axis, axisValue, readAxisSettings } from './axis.ts';
import type { BlockInstance } from '../../graph/types.ts';

const fresh = () => axis.setup({} as never, {} as never);

const block = (settings: Record<string, unknown> = {}): BlockInstance => ({
  id: 'axis1',
  type: 'axis',
  label: 'axis1',
  settings,
});

describe('Axis math', () => {
  it('maps the range onto 0 to 1', () => {
    const range = { min: 0, max: 640 };
    expect(axisValue(0, range, false)).toBe(0);
    expect(axisValue(320, range, false)).toBe(0.5);
    expect(axisValue(640, range, false)).toBe(1);
  });

  it('clamps values outside the range', () => {
    const range = { min: 0, max: 640 };
    expect(axisValue(-50, range, false)).toBe(0);
    expect(axisValue(900, range, false)).toBe(1);
  });

  it('inverts', () => {
    const range = { min: 0, max: 100 };
    expect(axisValue(0, range, true)).toBe(1);
    expect(axisValue(25, range, true)).toBe(0.75);
    expect(axisValue(500, range, true)).toBe(0);
  });

  it('handles reversed and empty ranges', () => {
    expect(axisValue(25, { min: 100, max: 0 }, false)).toBe(0.75);
    expect(axisValue(5, { min: 3, max: 3 }, false)).toBe(0);
  });

  it("follows the Input's range by default, so a resize updates it", () => {
    expect(axis.compute(fresh(), block(), 320, { min: 0, max: 640 })).toBe(0.5);
    expect(axis.compute(fresh(), block(), 320, { min: 0, max: 1280 })).toBe(0.25);
  });

  it('uses an edited range when set', () => {
    const b = block({ range: { min: 100, max: 200 } });
    expect(axis.compute(fresh(), b, 150, { min: 0, max: 640 })).toBe(0.5);
  });

  it('outputs 0 when nothing is connected', () => {
    expect(axis.compute(fresh(), block(), undefined, undefined)).toBe(0);
  });

  it('reads settings with defaults', () => {
    const defaults = {
      range: null,
      invert: false,
      curve: 'linear',
      smoothing: 0,
      steps: 0,
      press: 'hold',
    };
    expect(readAxisSettings(block())).toEqual(defaults);
    expect(
      readAxisSettings(block({ invert: true, range: { min: 1 }, steps: 1, curve: 'wobbly' })),
    ).toEqual({ ...defaults, invert: true });
  });
});

describe('Axis settings', () => {
  const range = { min: 0, max: 1 };

  it('curves: ease in squares, ease out mirrors that', () => {
    expect(axis.compute(fresh(), block({ curve: 'easeIn' }), 0.5, range)).toBe(0.25);
    expect(axis.compute(fresh(), block({ curve: 'easeOut' }), 0.5, range)).toBe(0.75);
  });

  it('steps snap to levels', () => {
    expect(axis.compute(fresh(), block({ steps: 3 }), 0.3, range)).toBe(0.5);
    expect(axis.compute(fresh(), block({ steps: 3 }), 0.2, range)).toBe(0);
  });

  it('smoothing moves part of the way each frame, from 0', () => {
    const state = fresh();
    const b = block({ smoothing: 0.75 });
    expect(axis.compute(state, b, 1, range)).toBe(0.25);
    expect(axis.compute(state, b, 1, range)).toBe(0.4375);
  });

  it('toggle flips on each new press, not while held', () => {
    const state = fresh();
    const b = block({ press: 'toggle' });
    const presses = [0, 1, 1, 0, 0, 1, 0].map((raw) => axis.compute(state, b, raw, range));
    expect(presses).toEqual([0, 1, 1, 1, 1, 0, 0]);
  });
});

describe('generated Axis code matches the engine', () => {
  /** Runs the Axis's generated lines as a tiny sketch, one call per frame. */
  function sketchAxis(settings: Record<string, unknown>) {
    const lines = axis.code('axis1', block(settings), {
      variable: 'raw',
      description: 'input',
      range: ['0', '1'],
    });
    const body = `${(lines.globals ?? []).join('\n')}
      return function frame(raw) { ${(lines.draw ?? []).join('\n')}
      return axis1; };`;
    const make = new Function('constrain', 'map', 'lerp', 'round', body);
    return make(
      (n: number, lo: number, hi: number) => Math.max(Math.min(n, hi), lo),
      (n: number, a: number, b: number, c: number, d: number) => ((n - a) / (b - a)) * (d - c) + c,
      (a: number, b: number, t: number) => t * (b - a) + a,
      Math.round,
    ) as (raw: number) => number;
  }

  const inputs = [0, 0.2, 0.9, 1, 1, 0.4, 0, 1, 0.7, 0.05, 0.6, 0.6, 0.6];
  const combos: Record<string, unknown>[] = [
    {},
    { invert: true },
    { curve: 'easeIn', steps: 4 },
    { curve: 'easeOut', smoothing: 0.8 },
    { invert: true, smoothing: 0.35, steps: 5, curve: 'easeIn' },
    { press: 'toggle' },
    { press: 'toggle', invert: true, smoothing: 0.5 },
  ];
  it.each(combos.map((c) => [JSON.stringify(c), c]))('%s', (_name, settings) => {
    const frame = sketchAxis(settings);
    const state = fresh();
    for (const raw of inputs) {
      expect(frame(raw)).toBe(axis.compute(state, block(settings), raw, { min: 0, max: 1 }));
    }
  });
});
