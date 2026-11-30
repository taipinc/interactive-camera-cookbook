import type { ModifierDefinition, ModifierVariant } from '../types.ts';
import leftPixels from '../../pixels/mirror/mirrorLeft.js?raw';
import rightPixels from '../../pixels/mirror/mirrorRight.js?raw';
import topPixels from '../../pixels/mirror/mirrorTop.js?raw';
import bottomPixels from '../../pixels/mirror/mirrorBottom.js?raw';
import leftShader from '../../shaders/mirror/mirrorLeft.js?raw';
import rightShader from '../../shaders/mirror/mirrorRight.js?raw';
import topShader from '../../shaders/mirror/mirrorTop.js?raw';
import bottomShader from '../../shaders/mirror/mirrorBottom.js?raw';

function side(id: string, label: string, name: string, pixels: string, shader: string) {
  return {
    id,
    label,
    params: ['position'],
    implementations: {
      pixels: { functionName: name, source: pixels },
      shader: { functionName: `${name}Filter`, source: shader },
    },
  } satisfies ModifierVariant;
}

export const mirror: ModifierDefinition = {
  type: 'mirror',
  component: 'modifier',
  name: 'Mirror',
  description: 'Reflect one side onto the other',
  inputs: [{ id: 'image', cable: 'image' }],
  outputs: [{ id: 'image', cable: 'image' }],
  params: [{ id: 'position', label: 'mirror line', min: 0, max: 1, default: 0.5 }],
  variants: {
    label: 'Reflect',
    options: [
      side('left', 'Left onto right', 'mirrorLeft', leftPixels, leftShader),
      side('right', 'Right onto left', 'mirrorRight', rightPixels, rightShader),
      side('top', 'Top onto bottom', 'mirrorTop', topPixels, topShader),
      side('bottom', 'Bottom onto top', 'mirrorBottom', bottomPixels, bottomShader),
    ],
  },
};
