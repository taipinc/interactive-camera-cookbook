import type { ModifierDefinition } from '../types.ts';
import pixelsSource from '../../pixels/threshold.js?raw';
import shaderSource from '../../shaders/threshold.js?raw';

export const threshold: ModifierDefinition = {
  type: 'threshold',
  component: 'modifier',
  name: 'Threshold',
  description: 'Only black and white',
  inputs: [{ id: 'image', cable: 'image' }],
  outputs: [{ id: 'image', cable: 'image' }],
  params: [{ id: 'level', label: 'level', min: 0, max: 1, default: 0.5 }],
  implementations: {
    pixels: { functionName: 'threshold', source: pixelsSource },
    shader: { functionName: 'thresholdFilter', source: shaderSource },
  },
};
