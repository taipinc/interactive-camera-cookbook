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
    if (!image) return;
    // The GPU surface (a WEBGL graphics) shows its picture on `elt`; p5's 2D image() would
    // read its unused `canvas` instead, so draw that one directly.
    const elt = (image as { elt?: unknown }).elt;
    if (elt instanceof HTMLCanvasElement) {
      (p.drawingContext as CanvasRenderingContext2D).drawImage(elt, 0, 0, p.width, p.height);
    } else {
      p.image(image, 0, 0, p.width, p.height);
    }
  },
};
