import { registry } from '../blocks/registry.ts';
import basic from '../recipes/basic.json';
import {
  canConnect,
  connect,
  disconnect,
  loadGraph,
  removeBlock,
  topologicalOrder,
  upgradeGraph,
  validateGraph,
} from './graph.ts';
import type { Graph } from './types.ts';

function basicGraph(): Graph {
  const loaded = loadGraph(structuredClone(basic), registry);
  if (!loaded.ok) throw new Error(loaded.reason);
  return loaded.value;
}

function withInvert(graph: Graph): Graph {
  return {
    ...graph,
    blocks: [...graph.blocks, { id: 'invert1', type: 'invert', label: 'invert1' }],
  };
}

describe('graph model', () => {
  it('loads the Basic recipe as a valid graph', () => {
    const graph = basicGraph();
    expect(graph.schemaVersion).toBe(1);
    expect(validateGraph(graph, registry)).toEqual([]);
  });

  it('round-trips through JSON unchanged', () => {
    const graph = basicGraph();
    expect(JSON.parse(JSON.stringify(graph))).toEqual(graph);
  });

  it('refuses an image cable into a value port', () => {
    const check = canConnect(
      basicGraph(),
      registry,
      { block: 'webcam1', port: 'image' },
      { block: 'axis1', port: 'in' },
    );
    expect(check).toEqual({ ok: false, reason: 'An image cable only connects to an image port' });
  });

  it('refuses an Input value going straight into a Modifier parameter', () => {
    const check = canConnect(
      basicGraph(),
      registry,
      { block: 'mouse1', port: 'y' },
      { block: 'pixelate1', port: 'size' },
    );
    expect(check.ok).toBe(false);
  });

  it('refuses unknown ports', () => {
    const check = canConnect(
      basicGraph(),
      registry,
      { block: 'mouse1', port: 'z' },
      { block: 'axis1', port: 'in' },
    );
    expect(check).toEqual({ ok: false, reason: 'mouse1 has no output "z"' });
  });

  it('refuses cables that would make a loop', () => {
    let graph = withInvert(basicGraph());
    const first = connect(
      graph,
      registry,
      { block: 'pixelate1', port: 'image' },
      { block: 'invert1', port: 'image' },
    );
    if (!first.ok) throw new Error(first.reason);
    graph = first.value;
    const loop = canConnect(
      graph,
      registry,
      { block: 'invert1', port: 'image' },
      { block: 'pixelate1', port: 'image' },
    );
    expect(loop).toEqual({ ok: false, reason: 'That cable would make a loop' });
    const self = canConnect(
      graph,
      registry,
      { block: 'invert1', port: 'image' },
      { block: 'invert1', port: 'image' },
    );
    expect(self.ok).toBe(false);
  });

  it('replaces the cable already on an input port', () => {
    const graph = withInvert(basicGraph());
    const result = connect(
      graph,
      registry,
      { block: 'invert1', port: 'image' },
      { block: 'results', port: 'image' },
    );
    if (!result.ok) throw new Error(result.reason);
    const into = result.value.cables.filter((c) => c.to.block === 'results');
    expect(into).toEqual([
      { from: { block: 'invert1', port: 'image' }, to: { block: 'results', port: 'image' } },
    ]);
  });

  it('disconnects the cable into a port', () => {
    const graph = disconnect(basicGraph(), { block: 'pixelate1', port: 'size' });
    expect(graph.cables.some((c) => c.to.block === 'pixelate1' && c.to.port === 'size')).toBe(
      false,
    );
  });

  it('removing a block removes its cables and leaves the rest valid', () => {
    const graph = removeBlock(basicGraph(), 'axis1');
    expect(graph.blocks.map((b) => b.id)).not.toContain('axis1');
    expect(graph.cables.some((c) => c.from.block === 'axis1' || c.to.block === 'axis1')).toBe(
      false,
    );
    expect(graph.cables).toHaveLength(2);
    expect(validateGraph(graph, registry)).toEqual([]);
  });

  it('does not change the graph passed in', () => {
    const graph = basicGraph();
    const before = structuredClone(graph);
    removeBlock(graph, 'pixelate1');
    connect(
      withInvert(graph),
      registry,
      { block: 'webcam1', port: 'image' },
      { block: 'invert1', port: 'image' },
    );
    expect(graph).toEqual(before);
  });

  it('orders blocks so each comes after what feeds it', () => {
    const order = topologicalOrder(basicGraph());
    const before = (a: string, b: string) => order.indexOf(a) < order.indexOf(b);
    expect(order).toHaveLength(5);
    expect(before('webcam1', 'pixelate1')).toBe(true);
    expect(before('mouse1', 'axis1')).toBe(true);
    expect(before('axis1', 'pixelate1')).toBe(true);
    expect(before('pixelate1', 'results')).toBe(true);
  });

  it('reports invalid graphs', () => {
    const graph = basicGraph();
    const bad: Graph = {
      ...graph,
      blocks: [
        ...graph.blocks,
        { id: 'webcam1', type: 'webcam', label: 'webcam2' },
        { id: 'x', type: 'nope', label: 'x' },
        { id: 'results2', type: 'results', label: 'results2' },
      ],
      cables: [
        ...graph.cables,
        { from: { block: 'mouse1', port: 'y' }, to: { block: 'axis1', port: 'in' } },
      ],
    };
    const errors = validateGraph(bad, registry);
    expect(errors).toContain('Duplicate block id "webcam1"');
    expect(errors).toContain('Unknown block type "nope"');
    expect(errors).toContain('Only one Results block is allowed');
    expect(errors).toContain('More than one cable into axis1.in');
  });

  it('checks the schema version when loading', () => {
    expect(upgradeGraph({ ...basic, schemaVersion: 2 })).toEqual({
      ok: false,
      reason: 'Saved with a newer Cookbook (schema 2)',
    });
    expect(upgradeGraph({ blocks: [] })).toEqual({ ok: false, reason: 'Missing schemaVersion' });
    expect(upgradeGraph('hello').ok).toBe(false);
    expect(upgradeGraph({ schemaVersion: 1, settings: {}, blocks: [] }).ok).toBe(false);
  });
});
