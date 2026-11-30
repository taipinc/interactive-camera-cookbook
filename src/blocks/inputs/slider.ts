import type p5 from 'p5';
import type { InputDefinition } from '../types.ts';

interface SliderState {
  slider: p5.Element;
}

export const slider: InputDefinition<SliderState> = {
  type: 'slider',
  component: 'input',
  name: 'Slider',
  description: 'An on-screen slider under the picture',
  inputs: [],
  outputs: [{ id: 'value', cable: 'value', signal: 'raw' }],
  setup(ctx, block) {
    // The same call the sketch makes: p5 puts the slider under the canvas.
    const element = ctx.p.createSlider(0, 100, 50);
    element.addClass('preview-control');
    element.attribute('aria-label', block.label);
    return { slider: element };
  },
  update(_ctx, state, block) {
    state.slider.attribute('aria-label', block.label);
    return { value: Number(state.slider.value()) };
  },
  ranges() {
    return { value: { min: 0, max: 100 } };
  },
  teardown(state) {
    state.slider.remove();
  },
  code: {
    variable: (name) => `${name}Value`,
    range: () => ['0', '100'],
    lines(name) {
      return {
        globals: [`let ${name};`],
        setup: [
          `// INPUT: ${name}, a slider under the canvas, from 0 to 100, starting at 50`,
          `${name} = createSlider(0, 100, 50);`,
        ],
        draw: [`// INPUT: ${name}, where the slider is now`, `let ${name}Value = ${name}.value();`],
      };
    },
  },
};
