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
    { id: 'pressed', cable: 'value', signal: 'raw', binary: true },
  ],
  setup() {
    return null;
  },
  update(ctx) {
    const { p } = ctx;
    return { x: p.mouseX, y: p.mouseY, pressed: p.mouseIsPressed ? 1 : 0 };
  },
  code: {
    variable: (name, port) => name + port.charAt(0).toUpperCase() + port.slice(1),
    range(port) {
      if (port === 'x') return ['0', 'width'];
      if (port === 'y') return ['0', 'height'];
      return ['0', '1'];
    },
    lines(name, _block, ports) {
      const value: Record<string, string> = {
        x: 'mouseX',
        y: 'mouseY',
        pressed: 'mouseIsPressed ? 1 : 0',
      };
      const what =
        ports.includes('pressed') && ports.length === 1 ? 'the mouse button' : 'the mouse position';
      return {
        draw: [
          `// INPUT: ${name}, ${what}`,
          ...ports.map((port) => `let ${mouse.code.variable(name, port)} = ${value[port]};`),
        ],
      };
    },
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
