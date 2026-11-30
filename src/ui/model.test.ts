import { registry } from '../blocks/registry.ts';
import { validateGraph } from '../graph/graph.ts';
import type { Graph } from '../graph/types.ts';
import basic from '../recipes/basic.json';
import {
  chainFeed,
  createReducer,
  labelError,
  nextLabel,
  type Action,
  type BoardState,
} from './model.ts';

const reduce = createReducer(registry);
const run = (state: BoardState, ...actions: Action[]) => actions.reduce(reduce, state);
const basicState = (): BoardState => ({ graph: structuredClone(basic) as Graph, selected: null });
const emptyState = () => run(basicState(), { type: 'clear' });
const imageChain = (graph: Graph) =>
  graph.cables
    .filter((c) => c.to.port === 'image')
    .map((c) => `${c.from.block}>${c.to.block}`)
    .sort();
const valueCables = (graph: Graph) =>
  graph.cables
    .filter((c) => c.to.port !== 'image')
    .map((c) => `${c.from.block}.${c.from.port}>${c.to.block}.${c.to.port}`)
    .sort();

describe('board model', () => {
  it('builds the Basic recipe from an empty board', () => {
    const state = run(
      emptyState(),
      { type: 'add', blockType: 'webcam' },
      { type: 'add', blockType: 'mouse' },
      { type: 'add', blockType: 'axis' },
      { type: 'add', blockType: 'pixelate' },
      { type: 'connect', from: { block: 'mouse1', port: 'x' }, to: { block: 'axis1', port: 'in' } },
      {
        type: 'connect',
        from: { block: 'axis1', port: 'out' },
        to: { block: 'pixelate1', port: 'size' },
      },
    );
    expect(validateGraph(state.graph, registry)).toEqual([]);
    expect(imageChain(state.graph)).toEqual(imageChain(basic as Graph));
    expect(valueCables(state.graph)).toEqual(valueCables(basic as Graph));
    expect(state.selected).toBe('pixelate1');
  });

  it('clear keeps only Results', () => {
    const { graph } = emptyState();
    expect(graph.blocks.map((b) => b.type)).toEqual(['results']);
    expect(graph.cables).toEqual([]);
  });

  it('appends new Modifiers to the chain and keeps Results last', () => {
    const { graph } = run(basicState(), { type: 'add', blockType: 'invert' });
    expect(imageChain(graph)).toEqual([
      'invert1>results',
      'pixelate1>invert1',
      'webcam1>pixelate1',
    ]);
    expect(graph.blocks.at(-1)?.type).toBe('results');
  });

  it('joins the chain when a middle Modifier is removed', () => {
    const { graph } = run(
      basicState(),
      { type: 'add', blockType: 'invert' },
      { type: 'remove', id: 'pixelate1' },
    );
    expect(imageChain(graph)).toEqual(['invert1>results', 'webcam1>invert1']);
    expect(valueCables(graph)).toEqual(['mouse1.x>axis1.in']); // axis1 → size cable went too
  });

  it('removing an Axis returns the parameter to its manual value', () => {
    const { graph } = run(
      basicState(),
      { type: 'setParam', id: 'pixelate1', param: 'size', value: 9 },
      { type: 'remove', id: 'axis1' },
    );
    expect(valueCables(graph)).toEqual([]);
    expect(graph.blocks.find((b) => b.id === 'pixelate1')?.params).toEqual({ size: 9 });
  });

  it('when the chain Feed is removed, the next Feed takes over, or none', () => {
    let state = run(basicState(), { type: 'add', blockType: 'webcam' });
    expect(chainFeed(state.graph, registry)).toBe('webcam1'); // adding a second Feed changes nothing
    state = run(state, { type: 'remove', id: 'webcam1' });
    expect(chainFeed(state.graph, registry)).toBe('webcam2');
    state = run(state, { type: 'remove', id: 'webcam2' });
    expect(chainFeed(state.graph, registry)).toBeNull();
    expect(imageChain(state.graph)).toEqual(['pixelate1>results']);
  });

  it('a first Feed starts the chain; the Results choice can change it', () => {
    let state = run(
      emptyState(),
      { type: 'add', blockType: 'pixelate' },
      { type: 'add', blockType: 'webcam' },
    );
    expect(imageChain(state.graph)).toEqual(['pixelate1>results', 'webcam1>pixelate1']);
    state = run(state, { type: 'setChainFeed', feedId: null });
    expect(imageChain(state.graph)).toEqual(['pixelate1>results']);
  });

  it('refuses Results removal and invalid connections', () => {
    const state = basicState();
    expect(run(state, { type: 'remove', id: 'results' })).toBe(state);
    const refused = run(state, {
      type: 'connect',
      from: { block: 'webcam1', port: 'image' },
      to: { block: 'axis1', port: 'in' },
    });
    expect(refused).toBe(state);
  });

  it('moves a Modifier and rewires the chain in the new order', () => {
    const state = run(basicState(), { type: 'add', blockType: 'invert' });
    const moved = run(state, { type: 'move', id: 'invert1', index: 0 });
    expect(imageChain(moved.graph)).toEqual(
      ['invert1>pixelate1', 'pixelate1>results', 'webcam1>invert1'].sort(),
    );
    expect(valueCables(moved.graph)).toEqual(valueCables(state.graph)); // values untouched
    expect(moved.graph.blocks.at(-1)?.id).toBe('results');
    expect(validateGraph(moved.graph, registry)).toEqual([]);
    // Out of range clamps; moving to its own place changes nothing.
    expect(imageChain(run(moved, { type: 'move', id: 'invert1', index: 9 }).graph)).toEqual(
      imageChain(state.graph),
    );
    expect(run(state, { type: 'move', id: 'webcam1', index: 0 })).toBe(state);
  });

  it('removing the selected block clears the selection', () => {
    const state = run(
      basicState(),
      { type: 'select', id: 'axis1' },
      { type: 'remove', id: 'axis1' },
    );
    expect(state.selected).toBeNull();
  });

  it('renames with checks', () => {
    const { graph } = basicState();
    expect(labelError(graph, 'axis1', 'mouse1')).toBe('Another block is called mouse1');
    expect(labelError(graph, 'axis1', '  ')).toBe('A name is needed');
    expect(labelError(graph, 'axis1', 'speed')).toBeNull();
    const renamed = run(basicState(), { type: 'rename', id: 'axis1', label: ' speed ' });
    expect(renamed.graph.blocks.find((b) => b.id === 'axis1')?.label).toBe('speed');
    const refused = run(basicState(), { type: 'rename', id: 'axis1', label: 'mouse1' });
    expect(refused.graph.blocks.find((b) => b.id === 'axis1')?.label).toBe('axis1');
  });

  it('names new blocks with the first free number', () => {
    const { graph } = run(basicState(), { type: 'rename', id: 'pixelate1', label: 'pixelate2' });
    expect(nextLabel(graph, 'pixelate')).toBe('pixelate3'); // pixelate1 is still an id
  });

  it('changes settings and working size', () => {
    const { graph } = run(
      basicState(),
      { type: 'setSetting', id: 'webcam1', key: 'mirror', value: false },
      { type: 'setWorkingSize', width: 320, height: 240 },
    );
    expect(graph.blocks[0]?.settings).toEqual({ mirror: false });
    expect(graph.settings).toEqual({ workingWidth: 320, workingHeight: 240 });
  });
});
