import { jsString } from '../../codegen/names.ts';
import type { BlockInstance } from '../../graph/types.ts';
import type { InputDefinition } from '../types.ts';

export interface KeyboardSettings {
  /** The key for `pressed`, as p5's `key` names it: 'a', ' ' (space), 'Enter'… */
  key: string;
}

export function readKeyboardSettings(block: BlockInstance): KeyboardSettings {
  const key = block.settings?.key;
  return { key: typeof key === 'string' && key.length > 0 ? key : 'a' };
}

/** How a key is named for people: 'a' → "A", ' ' → "Space". */
export function keyName(key: string): string {
  if (key === ' ') return 'Space';
  return key.length === 1 ? key.toUpperCase() : key;
}

const VARIABLE: Record<string, string> = {
  pressed: 'Pressed',
  leftRight: 'LeftRight',
  upDown: 'UpDown',
};

export const keyboard: InputDefinition<null> = {
  type: 'keyboard',
  component: 'input',
  name: 'Keyboard',
  description: 'A key you choose, and the arrow keys',
  inputs: [],
  outputs: [
    { id: 'pressed', cable: 'value', signal: 'raw', binary: true },
    { id: 'leftRight', cable: 'value', signal: 'raw' },
    { id: 'upDown', cable: 'value', signal: 'raw' },
  ],
  setup() {
    return null;
  },
  update(ctx, _state, block) {
    const { p } = ctx;
    const down = (key: string) => (p.keyIsDown(key as never) ? 1 : 0);
    return {
      pressed: down(readKeyboardSettings(block).key),
      leftRight: down(p.RIGHT_ARROW as unknown as string) - down(p.LEFT_ARROW as unknown as string),
      upDown: down(p.UP_ARROW as unknown as string) - down(p.DOWN_ARROW as unknown as string),
    };
  },
  ranges() {
    return {
      pressed: { min: 0, max: 1 },
      leftRight: { min: -1, max: 1 },
      upDown: { min: -1, max: 1 },
    };
  },
  code: {
    variable: (name, port) => name + (VARIABLE[port] ?? port),
    range: (port) => (port === 'pressed' ? ['0', '1'] : ['-1', '1']),
    lines(name, block, ports) {
      const { key } = readKeyboardSettings(block);
      const lines: string[] = [];
      const what: string[] = [];
      if (ports.includes('pressed')) {
        what.push(`1 while ${keyName(key)} is held down`);
        lines.push(`let ${name}Pressed = keyIsDown(${jsString(key)}) ? 1 : 0;`);
      }
      if (ports.includes('leftRight')) {
        what.push('right arrow 1, left arrow -1');
        lines.push(
          `let ${name}LeftRight = (keyIsDown(RIGHT_ARROW) ? 1 : 0) - (keyIsDown(LEFT_ARROW) ? 1 : 0);`,
        );
      }
      if (ports.includes('upDown')) {
        what.push('up arrow 1, down arrow -1');
        lines.push(
          `let ${name}UpDown = (keyIsDown(UP_ARROW) ? 1 : 0) - (keyIsDown(DOWN_ARROW) ? 1 : 0);`,
        );
      }
      return { draw: [`// INPUT: ${name}, the keyboard: ${what.join('; ')}`, ...lines] };
    },
  },
};
