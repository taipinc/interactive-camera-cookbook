import type { ModifierDefinition } from '../types.ts';
import pixelsSource from '../../pixels/shift.js?raw';
import shaderSource from '../../shaders/shift.js?raw';

export const shift: ModifierDefinition = {
  type: 'shift',
  component: 'modifier',
  name: 'Shift',
  description: 'Slide the picture; it wraps around',
  inputs: [{ id: 'image', cable: 'image' }],
  outputs: [{ id: 'image', cable: 'image' }],
  params: [
    { id: 'across', label: 'across', min: 0, max: 1, default: 0.25 },
    { id: 'down', label: 'down', min: 0, max: 1, default: 0 },
  ],
  implementations: {
    pixels: { functionName: 'shift', source: pixelsSource },
    shader: { functionName: 'shiftFilter', source: shaderSource },
  },
};
