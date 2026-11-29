import type { ModifierDefinition } from '../types.ts';
import pixelsSource from '../../pixels/invert.js?raw';
import shaderSource from '../../shaders/invert.js?raw';

export const invert: ModifierDefinition = {
  type: 'invert',
  component: 'modifier',
  name: 'Invert',
  description: 'Turn colors into their opposites',
  inputs: [{ id: 'image', cable: 'image' }],
  outputs: [{ id: 'image', cable: 'image' }],
  params: [{ id: 'amount', label: 'amount', min: 0, max: 1, default: 1 }],
  implementations: {
    pixels: { functionName: 'invert', source: pixelsSource },
    shader: { functionName: 'invertFilter', source: shaderSource },
  },
};
