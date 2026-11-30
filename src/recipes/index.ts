// The recipes in the Recipes menu: starting points that each show one idea. Basic loads when the
// Cookbook opens. Each is plain graph JSON, checked by the same loader as any saved setup.
import type { Graph } from '../graph/types.ts';
import basic from './basic.json';
import pulse from './pulse.json';
import keySwitch from './keySwitch.json';
import twoAxes from './twoAxes.json';
import sliderButton from './sliderButton.json';

export interface Recipe {
  id: string;
  name: string;
  description: string;
  graph: Graph;
}

export const RECIPES: Recipe[] = [
  {
    id: 'basic',
    name: 'Basic',
    description: 'Mouse left and right sets the pixel size',
    graph: basic as Graph,
  },
  {
    id: 'pulse',
    name: 'Pulse',
    description: 'An oscillator makes a threshold breathe',
    graph: pulse as Graph,
  },
  {
    id: 'keySwitch',
    name: 'Key switch',
    description: 'Press A to switch the invert on and off',
    graph: keySwitch as Graph,
  },
  {
    id: 'twoAxes',
    name: 'Two axes',
    description: 'Mouse x moves the mirror, mouse y zooms the blur',
    graph: twoAxes as Graph,
  },
  {
    id: 'sliderButton',
    name: 'Slider and button',
    description: 'A slider sets the pixel size; hold the button to invert',
    graph: sliderButton as Graph,
  },
];
