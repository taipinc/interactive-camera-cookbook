import type { BlockInstance } from '../../graph/types.ts';
import type { EngineContext } from '../types.ts';
import { keyboard } from './keyboard.ts';
import { oscillator, WAVES } from './oscillator.ts';

// Inputs that read time or keys are checked here, with a fake clock and keyboard: the generated
// lines run as a tiny sketch, and must give exactly what the engine gives.

const block = (type: string, settings: Record<string, unknown> = {}): BlockInstance => ({
  id: `${type}1`,
  type,
  label: `${type}1`,
  settings,
});

describe('Oscillator', () => {
  it.each(WAVES.map((w) => [w.id]))('%s: generated code matches the engine', (wave) => {
    for (const speed of [0.5, 1.3, 3]) {
      const b = block('oscillator', { wave, speed });
      const lines = oscillator.code.lines('osc1', b, ['value']).draw ?? [];
      const run = new Function(
        'millis',
        'cos',
        'abs',
        'TWO_PI',
        `${lines.join('\n')}\nreturn osc1Value;`,
      );
      for (const ms of [0, 130, 777, 1000, 2501, 9999]) {
        const p = { millis: () => ms } as unknown as EngineContext['p'];
        const engine = oscillator.update({ p } as EngineContext, null, b).value;
        expect(run(() => ms, Math.cos, Math.abs, Math.PI * 2)).toBe(engine);
        expect(engine).toBeGreaterThanOrEqual(0);
        expect(engine).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('Keyboard', () => {
  it('generated code matches the engine for the chosen key and the arrows', () => {
    const b = block('keyboard', { key: 'q' });
    const lines = keyboard.code.lines('keys1', b, ['pressed', 'leftRight', 'upDown']).draw ?? [];
    const run = new Function(
      'keyIsDown',
      'LEFT_ARROW',
      'RIGHT_ARROW',
      'UP_ARROW',
      'DOWN_ARROW',
      `${lines.join('\n')}\nreturn [keys1Pressed, keys1LeftRight, keys1UpDown];`,
    );
    const arrows = {
      LEFT_ARROW: 'ArrowLeft',
      RIGHT_ARROW: 'ArrowRight',
      UP_ARROW: 'ArrowUp',
      DOWN_ARROW: 'ArrowDown',
    };
    for (const held of [[], ['q'], ['ArrowLeft'], ['ArrowUp', 'q'], ['ArrowLeft', 'ArrowRight']]) {
      const keyIsDown = (k: string) => held.includes(k);
      const p = { keyIsDown, ...arrows } as unknown as EngineContext['p'];
      const engine = keyboard.update({ p } as EngineContext, null, b);
      expect(run(keyIsDown, ...Object.values(arrows))).toEqual([
        engine.pressed,
        engine.leftRight,
        engine.upDown,
      ]);
    }
  });

  it('only writes lines for the values in use', () => {
    const lines = keyboard.code.lines('keys1', block('keyboard'), ['upDown']).draw ?? [];
    expect(lines.join('\n')).not.toMatch(/Pressed|LeftRight/);
  });
});
