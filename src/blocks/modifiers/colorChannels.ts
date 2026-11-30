import type { ModifierDefinition } from '../types.ts';
import pixelsSource from '../../pixels/colorChannels.js?raw';
import shaderSource from '../../shaders/colorChannels.js?raw';

export const colorChannels: ModifierDefinition = {
  type: 'colorChannels',
  component: 'modifier',
  name: 'Color channels',
  description: 'More or less red, green and blue',
  inputs: [{ id: 'image', cable: 'image' }],
  outputs: [{ id: 'image', cable: 'image' }],
  params: [
    { id: 'red', label: 'red', min: 0, max: 2, default: 1.3 },
    { id: 'green', label: 'green', min: 0, max: 2, default: 1 },
    { id: 'blue', label: 'blue', min: 0, max: 2, default: 0.7 },
  ],
  implementations: {
    pixels: { functionName: 'colorChannels', source: pixelsSource },
    shader: { functionName: 'colorChannelsFilter', source: shaderSource },
  },
};
