// Graph operations: validation, connecting, removing, loading. All functions are pure: they
// return a new graph and never change the one passed in.
import { inputPorts, type PortDef, type Registry } from '../blocks/types.ts';
import {
  SCHEMA_VERSION,
  type BlockInstance,
  type Cable,
  type Graph,
  type PortRef,
} from './types.ts';

export type Result<T> = { ok: true; value: T } | { ok: false; reason: string };

export function findBlock(graph: Graph, id: string): BlockInstance | undefined {
  return graph.blocks.find((block) => block.id === id);
}

function findPort(
  graph: Graph,
  registry: Registry,
  ref: PortRef,
  direction: 'input' | 'output',
): Result<PortDef> {
  const block = findBlock(graph, ref.block);
  if (!block) return { ok: false, reason: `No block "${ref.block}"` };
  const def = registry[block.type];
  if (!def) return { ok: false, reason: `Unknown block type "${block.type}"` };
  const ports = direction === 'input' ? inputPorts(def) : def.outputs;
  const port = ports.find((p) => p.id === ref.port);
  if (!port) return { ok: false, reason: `${block.label} has no ${direction} "${ref.port}"` };
  return { ok: true, value: port };
}

function sameRef(a: PortRef, b: PortRef): boolean {
  return a.block === b.block && a.port === b.port;
}

/** True when a path of cables already leads from block `from` to block `to`. */
function hasPath(cables: Cable[], from: string, to: string): boolean {
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    if (current === to) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const cable of cables) {
      if (cable.from.block === current) stack.push(cable.to.block);
    }
  }
  return false;
}

/** Checks one cable against the graph (ignoring any cable already on the same input port). */
export function canConnect(
  graph: Graph,
  registry: Registry,
  from: PortRef,
  to: PortRef,
): Result<null> {
  const out = findPort(graph, registry, from, 'output');
  if (!out.ok) return out;
  const inp = findPort(graph, registry, to, 'input');
  if (!inp.ok) return inp;
  if (out.value.cable !== inp.value.cable) {
    return {
      ok: false,
      reason:
        out.value.cable === 'image'
          ? 'An image cable only connects to an image port'
          : 'A value cable only connects to a value port',
    };
  }
  if (out.value.signal !== inp.value.signal) {
    return {
      ok: false,
      reason:
        out.value.signal === 'raw'
          ? 'Input values go through an Axis first'
          : 'An Axis output connects to a Modifier parameter',
    };
  }
  const others = graph.cables.filter((cable) => !sameRef(cable.to, to));
  if (from.block === to.block || hasPath(others, to.block, from.block)) {
    return { ok: false, reason: 'That cable would make a loop' };
  }
  return { ok: true, value: null };
}

/** Adds a cable. An input port takes one cable, so any cable already on `to` is replaced. */
export function connect(
  graph: Graph,
  registry: Registry,
  from: PortRef,
  to: PortRef,
): Result<Graph> {
  const check = canConnect(graph, registry, from, to);
  if (!check.ok) return check;
  const cables = graph.cables.filter((cable) => !sameRef(cable.to, to));
  return { ok: true, value: { ...graph, cables: [...cables, { from, to }] } };
}

/** Removes the cable going into an input port. */
export function disconnect(graph: Graph, to: PortRef): Graph {
  return { ...graph, cables: graph.cables.filter((cable) => !sameRef(cable.to, to)) };
}

/**
 * Removes a block and every cable touching it. A parameter that loses its Axis falls back to
 * its manual value automatically, because manual values live on the Modifier block.
 */
export function removeBlock(graph: Graph, id: string): Graph {
  return {
    ...graph,
    blocks: graph.blocks.filter((block) => block.id !== id),
    cables: graph.cables.filter((cable) => cable.from.block !== id && cable.to.block !== id),
  };
}

/** The cable going into an input port, if any. */
export function cableInto(graph: Graph, to: PortRef): Cable | undefined {
  return graph.cables.find((cable) => sameRef(cable.to, to));
}

/** Block ids ordered so every block comes after the blocks that feed it. */
export function topologicalOrder(graph: Graph): string[] {
  const incoming = new Map<string, number>(graph.blocks.map((block) => [block.id, 0]));
  for (const cable of graph.cables) {
    incoming.set(cable.to.block, (incoming.get(cable.to.block) ?? 0) + 1);
  }
  // Start from blocks with nothing coming in, in their saved order, so the result is stable.
  const ready = graph.blocks.filter((block) => incoming.get(block.id) === 0).map((b) => b.id);
  const order: string[] = [];
  while (ready.length > 0) {
    const id = ready.shift() as string;
    order.push(id);
    for (const cable of graph.cables) {
      if (cable.from.block !== id) continue;
      const left = (incoming.get(cable.to.block) ?? 0) - 1;
      incoming.set(cable.to.block, left);
      if (left === 0) ready.push(cable.to.block);
    }
  }
  return order;
}

/** Every problem with a graph, as readable messages. An empty list means the graph is valid. */
export function validateGraph(graph: Graph, registry: Registry): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const labels = new Set<string>();
  let results = 0;
  for (const block of graph.blocks) {
    if (ids.has(block.id)) errors.push(`Duplicate block id "${block.id}"`);
    ids.add(block.id);
    if (labels.has(block.label)) errors.push(`Duplicate label "${block.label}"`);
    labels.add(block.label);
    const def = registry[block.type];
    if (!def) {
      errors.push(`Unknown block type "${block.type}"`);
      continue;
    }
    if (def.component === 'results') results += 1;
  }
  if (results > 1) errors.push('Only one Results block is allowed');

  const usedInputs = new Set<string>();
  for (const cable of graph.cables) {
    const key = `${cable.to.block}.${cable.to.port}`;
    if (usedInputs.has(key)) errors.push(`More than one cable into ${key}`);
    usedInputs.add(key);
    const others = graph.cables.filter((c) => c !== cable);
    const check = canConnect({ ...graph, cables: others }, registry, cable.from, cable.to);
    if (!check.ok) errors.push(`${cable.from.block}.${cable.from.port} → ${key}: ${check.reason}`);
  }
  return errors;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Turns saved JSON of any supported schema version into the current Graph shape.
 * Version 1 is the first version, so there is nothing to upgrade yet.
 */
export function upgradeGraph(json: unknown): Result<Graph> {
  if (!isObject(json)) return { ok: false, reason: 'A graph must be a JSON object' };
  const version = json.schemaVersion;
  if (typeof version !== 'number') return { ok: false, reason: 'Missing schemaVersion' };
  if (version > SCHEMA_VERSION) {
    return { ok: false, reason: `Saved with a newer Cookbook (schema ${version})` };
  }
  if (version < 1) return { ok: false, reason: `Unknown schema version ${version}` };
  const { settings, blocks, cables } = json;
  if (!isObject(settings) || !Array.isArray(blocks) || !Array.isArray(cables)) {
    return { ok: false, reason: 'A graph needs settings, blocks and cables' };
  }
  return { ok: true, value: json as unknown as Graph };
}

/** Loads saved JSON: upgrade, then validate. */
export function loadGraph(json: unknown, registry: Registry): Result<Graph> {
  const upgraded = upgradeGraph(json);
  if (!upgraded.ok) return upgraded;
  const errors = validateGraph(upgraded.value, registry);
  if (errors.length > 0) return { ok: false, reason: errors.join('\n') };
  return upgraded;
}
