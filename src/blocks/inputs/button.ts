import { jsString } from '../../codegen/names.ts';
import type p5 from 'p5';
import type { InputDefinition } from '../types.ts';

interface ButtonState {
  button: p5.Element;
  pressed: number;
}

export const button: InputDefinition<ButtonState> = {
  type: 'button',
  component: 'input',
  name: 'Button',
  description: 'An on-screen button under the picture',
  inputs: [],
  outputs: [{ id: 'pressed', cable: 'value', signal: 'raw', binary: true }],
  setup(ctx, block) {
    // The same calls the sketch makes: p5 puts the button under the canvas.
    const element = ctx.p.createButton(block.label);
    element.addClass('preview-control');
    const state: ButtonState = { button: element, pressed: 0 };
    element.mousePressed(() => {
      state.pressed = 1;
    });
    return state;
  },
  update(ctx, state, block) {
    const elt = state.button.elt as HTMLButtonElement;
    if (elt.textContent !== block.label) elt.textContent = block.label;
    if (!ctx.p.mouseIsPressed) state.pressed = 0; // let go anywhere: not pressed any more
    return { pressed: state.pressed };
  },
  ranges() {
    return { pressed: { min: 0, max: 1 } };
  },
  teardown(state) {
    state.button.remove();
  },
  code: {
    variable: (name) => `${name}Pressed`,
    range: () => ['0', '1'],
    lines(name, block) {
      return {
        globals: [`let ${name};`, `let ${name}Pressed = 0; // 1 while ${name} is held down`],
        setup: [
          `// INPUT: ${name}, a button under the canvas`,
          `${name} = createButton(${jsString(block.label)});`,
          `${name}.mousePressed(${name}Down);`,
        ],
        draw: [
          `// INPUT: ${name}, 1 while the button is held down`,
          `if (!mouseIsPressed) {`,
          `  ${name}Pressed = 0; // let go anywhere: not pressed any more`,
          '}',
        ],
        functions: [
          `// INPUT: ${name}, called by p5 when the button is pressed`,
          `function ${name}Down() {`,
          `  ${name}Pressed = 1;`,
          '}',
        ],
      };
    },
  },
};
