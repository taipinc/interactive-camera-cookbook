import { registry } from '../blocks/registry.ts';
import type { Graph } from '../graph/types.ts';
import basic from '../recipes/basic.json';
import { createReducer, type BoardState } from './model.ts';
import { dropCable, portsOf, type PortEnd } from './ports.ts';

const graph = () => structuredClone(basic) as Graph;
const out = (block: string, port: string): PortEnd => ({ block, port, direction: 'out' });
const inp = (block: string, port: string): PortEnd => ({ block, port, direction: 'in' });

describe('portsOf', () => {
  it('puts image ports top and bottom on Modifiers, values left and right', () => {
    const ports = portsOf(registry.pixelate!);
    expect(ports.map((p) => `${p.direction} ${p.id} ${p.kind} ${p.side}`)).toEqual([
      'in image image top',
      'in size value left',
      'out image image bottom',
    ]);
    expect(portsOf(registry.mouse!).map((p) => p.label)).toEqual(['x', 'y', 'pressed']);
    expect(portsOf(registry.results!).map((p) => p.side)).toEqual(['left']);
  });
});

describe('dropCable', () => {
  it('refuses an image cable on a value port, with a hint', () => {
    expect(dropCable(graph(), registry, out('webcam1', 'image'), inp('pixelate1', 'size'))).toEqual(
      { ok: false, reason: 'An image cable only connects to an image port' },
    );
  });

  it('refuses an Input straight into a Modifier, and output to output', () => {
    const g = graph();
    expect(dropCable(g, registry, out('mouse1', 'y'), inp('pixelate1', 'size'))).toEqual({
      ok: false,
      reason: 'Input values go through an Axis first',
    });
    expect(dropCable(g, registry, out('mouse1', 'y'), out('axis1', 'out')).ok).toBe(false);
  });

  it('connects in either drag direction and replaces the old cable', () => {
    const g = graph();
    const forward = dropCable(g, registry, out('mouse1', 'y'), inp('axis1', 'in'));
    const backward = dropCable(g, registry, inp('axis1', 'in'), out('mouse1', 'y'));
    const connect = {
      type: 'connect',
      from: { block: 'mouse1', port: 'y' },
      to: { block: 'axis1', port: 'in' },
    };
    expect(forward).toEqual({ ok: true, actions: [connect] });
    expect(backward).toEqual(forward);
  });

  it('a Feed cable picks the chain Feed; Modifier image cables are refused', () => {
    const g = graph();
    expect(dropCable(g, registry, out('webcam1', 'image'), inp('results', 'image'))).toEqual({
      ok: true,
      actions: [{ type: 'setChainFeed', feedId: 'webcam1' }],
    });
    const reduce = createReducer(registry);
    const withInvert = reduce({ graph: g, selected: null } as BoardState, {
      type: 'add',
      blockType: 'invert',
    }).graph;
    const moved = dropCable(
      withInvert,
      registry,
      out('invert1', 'image'),
      inp('pixelate1', 'image'),
    );
    expect(moved.ok).toBe(false);
  });

  it('lifting a cable off its input and dropping it nowhere disconnects it', () => {
    const picked = { block: 'pixelate1', port: 'size' };
    expect(dropCable(graph(), registry, out('axis1', 'out'), null, picked)).toEqual({
      ok: true,
      actions: [{ type: 'disconnect', to: picked }],
    });
    expect(dropCable(graph(), registry, out('axis1', 'out'), null).ok).toBe(false);
  });
});
