import type { BlockInstance } from '../../graph/types.ts';
import type { AxisDefinition, ValueRange } from '../types.ts';

export interface AxisSettings {
  /** The input range. Null means "follow the connected Input's range" (updates on resize). */
  range: ValueRange | null;
  invert: boolean;
}

export function readAxisSettings(block: BlockInstance): AxisSettings {
  const s = block.settings ?? {};
  const range = s.range as Partial<ValueRange> | null | undefined;
  return {
    range:
      range && typeof range.min === 'number' && typeof range.max === 'number'
        ? { min: range.min, max: range.max }
        : null,
    invert: s.invert === true,
  };
}

/** The Axis math: map a raw value from its range to 0..1, clamp it, and optionally flip it. */
export function axisValue(raw: number, range: ValueRange, invert: boolean): number {
  const span = range.max - range.min;
  let v = span === 0 ? 0 : (raw - range.min) / span;
  v = Math.min(1, Math.max(0, v));
  return invert ? 1 - v : v;
}

export const axis: AxisDefinition<null> = {
  type: 'axis',
  component: 'axis',
  name: 'Axis',
  description: 'Turn an input into a number from 0 to 1',
  inputs: [{ id: 'in', cable: 'value', signal: 'raw' }],
  outputs: [{ id: 'out', cable: 'value', signal: 'unit' }],
  setup() {
    return null;
  },
  code(name, block, source) {
    const settings = readAxisSettings(block);
    if (!source) {
      return { draw: [`// AXIS: ${name}, not connected yet, so it stays 0`, `let ${name} = 0;`] };
    }
    const [low, high] = settings.range
      ? [String(settings.range.min), String(settings.range.max)]
      : source.range;
    const flipped = settings.invert ? ', flipped' : '';
    const value =
      low === high ? '0' : `constrain(map(${source.variable}, ${low}, ${high}, 0, 1), 0, 1)`;
    return {
      draw: [
        `// AXIS: ${name}, ${source.description} turned into a number from 0 to 1${flipped}`,
        `let ${name} = ${settings.invert ? `1 - ${value}` : value};`,
      ],
    };
  },
  compute(_state, block, raw, sourceRange) {
    const settings = readAxisSettings(block);
    const range = settings.range ?? sourceRange;
    if (raw === undefined || !range) return 0;
    return axisValue(raw, range, settings.invert);
  },
};
