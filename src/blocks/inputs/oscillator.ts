import type { BlockInstance } from '../../graph/types.ts';
import type { InputDefinition } from '../types.ts';

export type Wave = 'sine' | 'triangle' | 'square' | 'saw';

export const WAVES: { id: Wave; label: string }[] = [
  { id: 'sine', label: 'Sine (smooth)' },
  { id: 'triangle', label: 'Triangle (steady up and down)' },
  { id: 'square', label: 'Square (on, off)' },
  { id: 'saw', label: 'Saw (up, then jump back)' },
];

export interface OscillatorSettings {
  wave: Wave;
  /** Cycles per second. */
  speed: number;
}

export function readOscillatorSettings(block: BlockInstance): OscillatorSettings {
  const s = block.settings ?? {};
  const speed = typeof s.speed === 'number' && s.speed > 0 ? Math.min(s.speed, 10) : 0.5;
  return { wave: WAVES.some((w) => w.id === s.wave) ? (s.wave as Wave) : 'sine', speed };
}

/** The wave's value at a point in its cycle (phase from 0 to 1). Same formulas as the code. */
export function waveValue(wave: Wave, phase: number): number {
  switch (wave) {
    case 'sine':
      return 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
    case 'triangle':
      return 1 - Math.abs(phase * 2 - 1);
    case 'square':
      return phase < 0.5 ? 1 : 0;
    case 'saw':
      return phase;
  }
}

const WAVE_CODE: Record<Wave, (phase: string) => string> = {
  sine: (t) => `0.5 - 0.5 * cos(${t} * TWO_PI); // starts at 0, smoothly up to 1 and back`,
  triangle: (t) => `1 - abs(${t} * 2 - 1); // straight up to 1 and straight back down`,
  square: (t) => `${t} < 0.5 ? 1 : 0; // 1 for the first half of each cycle, then 0`,
  saw: (t) => `${t}; // climbs from 0 to 1, then jumps back to 0`,
};

const format = (v: number) => String(Math.round(v * 1000) / 1000);

export const oscillator: InputDefinition<null> = {
  type: 'oscillator',
  component: 'input',
  name: 'Oscillator',
  description: 'A value that rises and falls by itself',
  inputs: [],
  outputs: [{ id: 'value', cable: 'value', signal: 'raw' }],
  setup() {
    return null;
  },
  update(ctx, _state, block) {
    const { wave, speed } = readOscillatorSettings(block);
    const phase = ((ctx.p.millis() / 1000) * Number(format(speed))) % 1;
    return { value: waveValue(wave, phase) };
  },
  ranges() {
    return { value: { min: 0, max: 1 } };
  },
  code: {
    variable: (name) => `${name}Value`,
    range: () => ['0', '1'],
    lines(name, block) {
      const { wave, speed } = readOscillatorSettings(block);
      const seconds = 1 / speed;
      const every = seconds === 1 ? 'once a second' : `one cycle every ${format(seconds)} seconds`;
      return {
        draw: [
          `// INPUT: ${name}, a ${wave} wave from 0 to 1, ${every}`,
          `let ${name}Phase = ((millis() / 1000) * ${format(speed)}) % 1; // how far into this cycle, 0 to 1`,
          `let ${name}Value = ${WAVE_CODE[wave](`${name}Phase`)}`,
        ],
      };
    },
  },
};
