import type { ResultsDefinition } from '../types.ts';

export const results: ResultsDefinition = {
  type: 'results',
  component: 'results',
  name: 'Results',
  description: 'The final picture',
  inputs: [{ id: 'image', cable: 'image' }],
  outputs: [],
  draw(ctx, image) {
    const { p } = ctx;
    p.background(0);
    if (image) p.image(image, 0, 0, p.width, p.height);
  },
};
