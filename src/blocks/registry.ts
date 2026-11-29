import type { Registry } from './types.ts';
import { webcam } from './feeds/webcam.ts';
import { mouse } from './inputs/mouse.ts';
import { axis } from './axis/axis.ts';
import { pixelate } from './modifiers/pixelate.ts';
import { invert } from './modifiers/invert.ts';
import { results } from './results/results.ts';

export const registry: Registry = {
  webcam,
  mouse,
  axis,
  pixelate,
  invert,
  results,
};
