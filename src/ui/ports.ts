// Where each block's ports sit on its card, and what dropping a cable between two ports does.
// Pure functions, unit-tested in ports.test.ts.
import { canConnect, cableInto, findBlock } from '../graph/graph.ts';
import type { Graph, PortRef } from '../graph/types.ts';
import type { BlockInstance } from '../graph/types.ts';
import {
  activeParams,
  inputPorts,
  type BlockDefinition,
  type CableKind,
  type Registry,
} from '../blocks/types.ts';
import type { Action } from './model.ts';

export type Side = 'left' | 'right' | 'top' | 'bottom';

export interface PortSpec {
  id: string;
  kind: CableKind;
  direction: 'in' | 'out';
  side: Side;
  /** Position along the side, from 0 to 1. */
  at: number;
  /** Shown next to the port only where a block has several outputs (an Input's x, y). */
  label?: string;
  /** Name for screen readers and tooltips. */
  title: string;
}

/**
 * Images flow down through the Modifiers column (in at the top, out at the bottom) and enter
 * Results from the left. Values flow left to right: out on the right, in on the left.
 */
export function portsOf(def: BlockDefinition, block?: BlockInstance): PortSpec[] {
  const ports: PortSpec[] = [];
  const spread = (i: number, n: number, from = 0.5, to = 0.5) =>
    n === 1 ? (from + to) / 2 : from + ((to - from) * i) / (n - 1);

  // A Modifier shows ports only for the parameters its chosen kind uses (Blur: Motion has
  // length and angle, Box has radius). Cables into hidden ports stay but are ignored.
  const active =
    def.component === 'modifier' && block ? activeParams(def, block).map((p) => p.id) : null;
  const ins = inputPorts(def).filter(
    (p) => p.cable === 'image' || !active || active.includes(p.id),
  );
  const valueIns = ins.filter((p) => p.cable === 'value');
  for (const port of ins) {
    if (port.cable === 'image') {
      const side: Side = def.component === 'modifier' ? 'top' : 'left';
      ports.push({ id: port.id, kind: 'image', direction: 'in', side, at: 0.5, title: 'image in' });
    }
  }
  valueIns.forEach((port, i) => {
    const param = def.component === 'modifier' ? def.params.find((p) => p.id === port.id) : null;
    ports.push({
      id: port.id,
      kind: 'value',
      direction: 'in',
      side: 'left',
      at: spread(i, valueIns.length, 0.45, 0.8),
      title: param ? `${param.label} in` : 'value in',
    });
  });

  const outs = def.outputs;
  outs.forEach((port, i) => {
    if (port.cable === 'image') {
      const side: Side = def.component === 'modifier' ? 'bottom' : 'right';
      ports.push({
        id: port.id,
        kind: 'image',
        direction: 'out',
        side,
        at: 0.5,
        title: 'image out',
      });
      return;
    }
    const several = outs.length > 1;
    ports.push({
      id: port.id,
      kind: 'value',
      direction: 'out',
      side: 'right',
      at: several ? spread(i, outs.length, 0.35, 0.85) : 0.5,
      label: several ? port.id : undefined,
      title: `${port.id} out`,
    });
  });
  return ports;
}

export interface PortEnd extends PortRef {
  direction: 'in' | 'out';
}

export type Drop = { ok: true; actions: Action[] } | { ok: false; reason: string };

/**
 * What dropping a cable dragged from `start` onto `end` does. `picked` is the input a cable was
 * picked up from, if the drag started by lifting an existing cable off its input.
 */
export function dropCable(
  graph: Graph,
  registry: Registry,
  start: PortEnd,
  end: PortEnd | null,
  picked: PortRef | null = null,
): Drop {
  const lift: Action[] = picked ? [{ type: 'disconnect', to: picked }] : [];
  if (!end) return picked ? { ok: true, actions: lift } : { ok: false, reason: '' };
  if (start.block === end.block && start.port === end.port && start.direction === end.direction) {
    return { ok: true, actions: [] }; // dropped back where it started
  }
  if (start.direction === end.direction) {
    return {
      ok: false,
      reason:
        start.direction === 'out'
          ? 'Connect an output to an input'
          : 'Connect an input to an output',
    };
  }
  const [o, i] = start.direction === 'out' ? [start, end] : [end, start];
  const from: PortRef = { block: o.block, port: o.port };
  const to: PortRef = { block: i.block, port: i.port };

  const check = canConnect(graph, registry, from, to);
  if (!check.ok) return check;

  const fromBlock = findBlock(graph, from.block);
  const fromDef = fromBlock && registry[fromBlock.type];
  const isImage = fromDef?.outputs.some((p) => p.id === from.port && p.cable === 'image');
  if (isImage) {
    // The image chain is wired automatically (SPEC: Chain in v1). A Feed's cable picks which
    // Feed starts it; the Modifiers' order is changed by dragging the Modifier cards.
    if (fromDef?.component !== 'feed') {
      return {
        ok: false,
        reason: 'Images go through the Modifiers in order. Drag a Modifier to move it.',
      };
    }
    return { ok: true, actions: [{ type: 'setChainFeed', feedId: from.block }] };
  }
  const existing = cableInto(graph, to);
  if (
    existing &&
    existing.from.block === from.block &&
    existing.from.port === from.port &&
    !picked
  ) {
    return { ok: true, actions: [] }; // already connected
  }
  return { ok: true, actions: [...lift, { type: 'connect', from, to }] };
}

export interface Point {
  x: number;
  y: number;
  side: Side | null;
}

const OUTWARD: Record<Side, [number, number]> = {
  left: [-1, 0],
  right: [1, 0],
  top: [0, -1],
  bottom: [0, 1],
};

/** A smooth curve leaving `a` and entering `b` along their sides. */
export function cablePath(a: Point, b: Point): string {
  const reach = Math.min(120, Math.max(28, Math.hypot(b.x - a.x, b.y - a.y) / 2));
  const [ax, ay] = a.side ? OUTWARD[a.side] : [0, 0];
  // A loose end (no side) comes in from the start port's direction.
  const [bx, by] = b.side ? OUTWARD[b.side] : [-ax, -ay];
  const f = (n: number) => Math.round(n * 10) / 10;
  return `M ${f(a.x)} ${f(a.y)} C ${f(a.x + ax * reach)} ${f(a.y + ay * reach)}, ${f(b.x + bx * reach)} ${f(b.y + by * reach)}, ${f(b.x)} ${f(b.y)}`;
}
