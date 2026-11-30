import type { BlockInstance } from '../../graph/types.ts';
import type { AxisDefinition, ValueRange } from '../types.ts';

export type Curve = 'linear' | 'easeIn' | 'easeOut';
export type PressMode = 'hold' | 'toggle';

export interface AxisSettings {
  /** The input range. Null means "follow the connected Input's range" (updates on resize). */
  range: ValueRange | null;
  invert: boolean;
  curve: Curve;
  /** 0 is off; up to 0.95, how much of the last value is kept each frame. */
  smoothing: number;
  /** 0 is off; otherwise the number of levels (2 or more) the value snaps to. */
  steps: number;
  /** For 0-or-1 values (a button): 1 while held, or each press flips between 0 and 1. */
  press: PressMode;
}

export const CURVES: { id: Curve; label: string }[] = [
  { id: 'linear', label: 'Straight' },
  { id: 'easeIn', label: 'Ease in (slow start)' },
  { id: 'easeOut', label: 'Ease out (slow end)' },
];

const clampNumber = (v: unknown, low: number, high: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : fallback;

export function readAxisSettings(block: BlockInstance): AxisSettings {
  const s = block.settings ?? {};
  const range = s.range as Partial<ValueRange> | null | undefined;
  const steps = Math.round(clampNumber(s.steps, 0, 20, 0));
  return {
    range:
      range && typeof range.min === 'number' && typeof range.max === 'number'
        ? { min: range.min, max: range.max }
        : null,
    invert: s.invert === true,
    curve: CURVES.some((c) => c.id === s.curve) ? (s.curve as Curve) : 'linear',
    smoothing: clampNumber(s.smoothing, 0, 0.95, 0),
    steps: steps < 2 ? 0 : steps,
    press: s.press === 'toggle' ? 'toggle' : 'hold',
  };
}

/**
 * How far the smoothed value moves toward the new value each frame. Rounded the same way the
 * generated code writes it, so the preview and the sketch use the very same number.
 */
export function followAmount(smoothing: number): number {
  return Math.round((1 - smoothing) * 1000) / 1000;
}

/** The Axis math: map a raw value from its range to 0..1, clamp it, and optionally flip it. */
export function axisValue(raw: number, range: ValueRange, invert: boolean): number {
  const span = range.max - range.min;
  let v = span === 0 ? 0 : (raw - range.min) / span;
  v = Math.min(1, Math.max(0, v));
  return invert ? 1 - v : v;
}

/** Remembered between frames: the smoothed value, and the toggle's state. */
export interface AxisState {
  smooth: number;
  on: number;
  was: number;
}

const format = (v: number) => String(Math.round(v * 1000) / 1000);

export const axis: AxisDefinition<AxisState> = {
  type: 'axis',
  component: 'axis',
  name: 'Axis',
  description: 'Turn an input into a number from 0 to 1',
  inputs: [{ id: 'in', cable: 'value', signal: 'raw' }],
  outputs: [{ id: 'out', cable: 'value', signal: 'unit' }],
  setup() {
    return { smooth: 0, on: 0, was: 0 };
  },
  code(name, block, source) {
    const settings = readAxisSettings(block);
    if (!source) {
      return { draw: [`// AXIS: ${name}, not connected yet, so it stays 0`, `let ${name} = 0;`] };
    }
    const [low, high] = settings.range
      ? [String(settings.range.min), String(settings.range.max)]
      : source.range;
    const value =
      low === high ? '0' : `constrain(map(${source.variable}, ${low}, ${high}, 0, 1), 0, 1)`;
    const toggle = settings.press === 'toggle';
    const notes: string[] = [];
    const globals: string[] = [];
    // Order: toggle → flip → curve → smoothing → steps (the same order as `compute`).
    const lines: string[] = [];
    if (toggle) {
      notes.push('each press flips it');
      globals.push(`let ${name}On = 0; // ${name}'s toggle: 0 or 1`);
      globals.push(`let ${name}Was = 0; // ${name}'s input last frame, to spot a new press`);
      lines.push(`let ${name} = ${value};`);
      lines.push(`if (${name} > 0.5 && ${name}Was <= 0.5) {`);
      lines.push(`  ${name}On = 1 - ${name}On; // a new press: flip between 0 and 1`);
      lines.push('}');
      lines.push(`${name}Was = ${name};`);
      lines.push(`${name} = ${name}On;`);
      if (settings.invert) lines.push(`${name} = 1 - ${name}; // flipped`);
    } else {
      lines.push(`let ${name} = ${settings.invert ? `1 - ${value}` : value};`);
    }
    if (settings.invert) notes.push('flipped');
    if (settings.curve === 'easeIn') {
      notes.push('eased in');
      lines.push(`${name} = ${name} * ${name}; // ease in: slow at first, fast at the end`);
    } else if (settings.curve === 'easeOut') {
      notes.push('eased out');
      lines.push(
        `${name} = 1 - (1 - ${name}) * (1 - ${name}); // ease out: fast at first, slow at the end`,
      );
    }
    if (settings.smoothing > 0) {
      const follow = followAmount(settings.smoothing);
      notes.push('smoothed');
      globals.push(`let ${name}Smooth = 0; // ${name}'s smoothed value, kept between frames`);
      lines.push(
        `${name}Smooth = lerp(${name}Smooth, ${name}, ${format(follow)}); // move ${format(follow * 100)}% of the way each frame`,
      );
      lines.push(`${name} = ${name}Smooth;`);
    }
    if (settings.steps > 0) {
      const gaps = settings.steps - 1;
      notes.push(`in ${settings.steps} steps`);
      lines.push(
        `${name} = round(${name} * ${gaps}) / ${gaps}; // snap to ${settings.steps} levels`,
      );
    }
    const extra = notes.length > 0 ? `, ${notes.join(', ')}` : '';
    return {
      ...(globals.length > 0 ? { globals } : {}),
      draw: [
        `// AXIS: ${name}, ${source.description} turned into a number from 0 to 1${extra}`,
        ...lines,
      ],
    };
  },
  compute(state, block, raw, sourceRange) {
    const settings = readAxisSettings(block);
    const range = settings.range ?? sourceRange;
    if (raw === undefined || !range) return 0;
    let v: number;
    if (settings.press === 'toggle') {
      const now = axisValue(raw, range, false);
      if (now > 0.5 && state.was <= 0.5) state.on = 1 - state.on;
      state.was = now;
      v = settings.invert ? 1 - state.on : state.on;
    } else {
      v = axisValue(raw, range, settings.invert);
    }
    if (settings.curve === 'easeIn') v = v * v;
    else if (settings.curve === 'easeOut') v = 1 - (1 - v) * (1 - v);
    if (settings.smoothing > 0) {
      // p5's lerp, in p5's order: amt * (stop - start) + start
      state.smooth = followAmount(settings.smoothing) * (v - state.smooth) + state.smooth;
      v = state.smooth;
    }
    if (settings.steps > 0) {
      const gaps = settings.steps - 1;
      v = Math.round(v * gaps) / gaps;
    }
    return v;
  },
};
