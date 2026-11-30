import type { ModifierDefinition } from '../types.ts';
import pixelsSource from '../../pixels/posterize.js?raw';
import shaderSource from '../../shaders/posterize.js?raw';

export const posterize: ModifierDefinition = {
  type: 'posterize',
  component: 'modifier',
  name: 'Posterize',
  description: 'A few flat colors, like a print',
  inputs: [{ id: 'image', cable: 'image' }],
  outputs: [{ id: 'image', cable: 'image' }],
  params: [{ id: 'levels', label: 'levels', min: 2, max: 8, default: 3, integer: true }],
  implementations: {
    pixels: { functionName: 'posterize', source: pixelsSource },
    shader: { functionName: 'posterizeFilter', source: shaderSource },
  },
};
