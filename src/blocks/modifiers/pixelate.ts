import type { ModifierDefinition } from '../types.ts';
import pixelsSource from '../../pixels/pixelate.js?raw';
import shaderSource from '../../shaders/pixelate.js?raw';

export const pixelate: ModifierDefinition = {
  type: 'pixelate',
  component: 'modifier',
  name: 'Pixelate',
  description: 'Big square pixels',
  inputs: [{ id: 'image', cable: 'image' }],
  outputs: [{ id: 'image', cable: 'image' }],
  params: [{ id: 'size', label: 'block size', min: 1, max: 20, default: 6, integer: true }],
  implementations: {
    pixels: { functionName: 'pixelate', source: pixelsSource },
    shader: { functionName: 'pixelateFilter', source: shaderSource },
  },
};
