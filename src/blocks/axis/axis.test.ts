import { axis, axisValue, readAxisSettings } from './axis.ts';
import type { BlockInstance } from '../../graph/types.ts';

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
    expect(axis.compute(null, block(), 320, { min: 0, max: 640 })).toBe(0.5);
    expect(axis.compute(null, block(), 320, { min: 0, max: 1280 })).toBe(0.25);
  });

  it('uses an edited range when set', () => {
    const b = block({ range: { min: 100, max: 200 } });
    expect(axis.compute(null, b, 150, { min: 0, max: 640 })).toBe(0.5);
  });

  it('outputs 0 when nothing is connected', () => {
    expect(axis.compute(null, block(), undefined, undefined)).toBe(0);
  });

  it('reads settings with defaults', () => {
    expect(readAxisSettings(block())).toEqual({ range: null, invert: false });
    expect(readAxisSettings(block({ invert: true, range: { min: 1 } }))).toEqual({
      range: null,
      invert: true,
    });
  });
});
