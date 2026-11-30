import type { ModifierDefinition } from '../types.ts';
import pixelsSource from '../../pixels/brightnessContrast.js?raw';
import shaderSource from '../../shaders/brightnessContrast.js?raw';

export const brightnessContrast: ModifierDefinition = {
  type: 'brightnessContrast',
  component: 'modifier',
  name: 'Brightness and contrast',
  description: 'Lighter, darker, punchier or flatter',
  inputs: [{ id: 'image', cable: 'image' }],
  outputs: [{ id: 'image', cable: 'image' }],
  params: [
    { id: 'brightness', label: 'brightness', min: -1, max: 1, default: 0 },
    { id: 'contrast', label: 'contrast', min: 0, max: 3, default: 1.5 },
  ],
  implementations: {
    pixels: { functionName: 'brightnessContrast', source: pixelsSource },
    shader: { functionName: 'brightnessContrastFilter', source: shaderSource },
  },
};
