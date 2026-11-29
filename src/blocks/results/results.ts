import type { ResultsDefinition } from '../types.ts';

export const results: ResultsDefinition = {
  type: 'results',
  component: 'results',
  name: 'Results',
  description: 'The final picture',
  inputs: [{ id: 'image', cable: 'image' }],
  outputs: [],
  code(hasImage) {
    return {
      draw: hasImage
        ? ['// RESULTS: draw the frame to fill the canvas', 'image(frame, 0, 0, width, height);']
        : ['// RESULTS: nothing reaches Results yet, so the canvas stays black', 'background(0);'],
    };
  },
  draw(ctx, image) {
    const { p } = ctx;
    p.background(0);
    if (image) p.image(image, 0, 0, p.width, p.height);
  },
};
