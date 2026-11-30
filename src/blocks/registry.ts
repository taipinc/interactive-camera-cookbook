import type { Registry } from './types.ts';
import { webcam } from './feeds/webcam.ts';
import { imageFile } from './feeds/imageFile.ts';
import { videoFile } from './feeds/videoFile.ts';
import { mouse } from './inputs/mouse.ts';
import { keyboard } from './inputs/keyboard.ts';
import { oscillator } from './inputs/oscillator.ts';
import { slider } from './inputs/slider.ts';
import { button } from './inputs/button.ts';
import { axis } from './axis/axis.ts';
import { pixelate } from './modifiers/pixelate.ts';
import { invert } from './modifiers/invert.ts';
import { brightnessContrast } from './modifiers/brightnessContrast.ts';
import { threshold } from './modifiers/threshold.ts';
import { posterize } from './modifiers/posterize.ts';
import { colorChannels } from './modifiers/colorChannels.ts';
import { mirror } from './modifiers/mirror.ts';
import { shift } from './modifiers/shift.ts';
import { blur } from './modifiers/blur.ts';
import { results } from './results/results.ts';

export const registry: Registry = {
  webcam,
  imageFile,
  videoFile,
  mouse,
  keyboard,
  oscillator,
  slider,
  button,
  axis,
  brightnessContrast,
  invert,
  threshold,
  posterize,
  colorChannels,
  pixelate,
  mirror,
  shift,
  blur,
  results,
};
