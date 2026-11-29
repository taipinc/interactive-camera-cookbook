import type { InputDefinition } from '../types.ts';

export const mouse: InputDefinition<null> = {
  type: 'mouse',
  component: 'input',
  name: 'Mouse',
  description: 'Mouse position and button',
  inputs: [],
  outputs: [
    { id: 'x', cable: 'value', signal: 'raw' },
    { id: 'y', cable: 'value', signal: 'raw' },
    { id: 'pressed', cable: 'value', signal: 'raw' },
  ],
  setup() {
    return null;
  },
  update(ctx) {
    const { p } = ctx;
    return { x: p.mouseX, y: p.mouseY, pressed: p.mouseIsPressed ? 1 : 0 };
  },
  ranges(ctx) {
    const { p } = ctx;
    return {
      x: { min: 0, max: p.width },
      y: { min: 0, max: p.height },
      pressed: { min: 0, max: 1 },
    };
  },
};
