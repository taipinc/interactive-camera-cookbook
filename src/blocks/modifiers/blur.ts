import type { ModifierDefinition, ModifierVariant } from '../types.ts';
import boxPixels from '../../pixels/blur/boxBlur.js?raw';
import gaussianPixels from '../../pixels/blur/gaussianBlur.js?raw';
import motionPixels from '../../pixels/blur/motionBlur.js?raw';
import zoomPixels from '../../pixels/blur/zoomBlur.js?raw';
import boxShader from '../../shaders/blur/boxBlur.js?raw';
import gaussianShader from '../../shaders/blur/gaussianBlur.js?raw';
import motionShader from '../../shaders/blur/motionBlur.js?raw';
import zoomShader from '../../shaders/blur/zoomBlur.js?raw';

function kind(
  id: string,
  label: string,
  params: string[],
  pixels: string,
  shader: string,
): ModifierVariant {
  const name = `${id}Blur`;
  return {
    id,
    label,
    params,
    implementations: {
      pixels: { functionName: name, source: pixels },
      shader: { functionName: `${name}Filter`, source: shader },
    },
  };
}

export const blur: ModifierDefinition = {
  type: 'blur',
  component: 'modifier',
  name: 'Blur',
  description: 'Soften: box, gaussian, motion or zoom',
  inputs: [{ id: 'image', cable: 'image' }],
  outputs: [{ id: 'image', cable: 'image' }],
  params: [
    { id: 'radius', label: 'radius', min: 1, max: 10, default: 3, integer: true },
    { id: 'trail', label: 'length', min: 2, max: 30, default: 12, integer: true },
    { id: 'angle', label: 'angle', min: 0, max: 180, default: 0 },
    { id: 'amount', label: 'amount', min: 0, max: 0.9, default: 0.3 },
    { id: 'centerX', label: 'center x', min: 0, max: 1, default: 0.5 },
    { id: 'centerY', label: 'center y', min: 0, max: 1, default: 0.5 },
  ],
  variants: {
    label: 'Kind',
    options: [
      kind('box', 'Box', ['radius'], boxPixels, boxShader),
      kind('gaussian', 'Gaussian', ['radius'], gaussianPixels, gaussianShader),
      kind('motion', 'Motion', ['trail', 'angle'], motionPixels, motionShader),
      kind('zoom', 'Zoom', ['amount', 'centerX', 'centerY'], zoomPixels, zoomShader),
    ],
  },
};
