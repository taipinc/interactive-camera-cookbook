// The code generator: writes a flat, readable p5.js sketch from a graph, following SPEC.md
// "Generated code rules", and records which lines belong to which block.
import { P5_VERSION } from '../p5Version.ts';
import { cableInto, findBlock } from '../graph/graph.ts';
import type { BlockInstance, Graph } from '../graph/types.ts';
import {
  activeParams,
  implementationsOf,
  resolveRunOn,
  shaderVariable,
  variantOf,
  type CodeLines,
  type CodeSource,
  type ModifierDefinition,
  type ParamDef,
  type Registry,
  type SourceFunction,
} from '../blocks/types.ts';
import { paramValue } from '../engine/runtime.ts';
import { reservedNames, uniqueName } from './names.ts';

export interface GeneratedSketch {
  code: string;
  /** For each line (index 0 = line 1), the ids of the blocks that produced it. */
  lineOwners: string[][];
  /** Each block's variable name in the sketch. */
  names: Record<string, string>;
}

export interface GenerateOptions {
  canvasWidth?: number;
  canvasHeight?: number;
}

interface Line {
  text: string;
  owners: string[];
}

/** Collects lines with their owners. */
class Writer {
  readonly lines: Line[] = [];
  add(text: string, owners: string[] = []): void {
    this.lines.push({ text, owners });
  }
  addAll(texts: string[] | undefined, owners: string[], indent = ''): void {
    for (const text of texts ?? []) this.add(indent + text, owners);
  }
}

/**
 * The image chain that reaches Results, from Feed to last Modifier. Empty when no Feed's image
 * gets to Results. Blocks outside this chain produce no code (no dead code).
 */
function imageChain(graph: Graph, registry: Registry, results: BlockInstance): BlockInstance[] {
  const chain: BlockInstance[] = [];
  let cable = cableInto(graph, { block: results.id, port: 'image' });
  while (cable) {
    const block = findBlock(graph, cable.from.block);
    const def = block && registry[block.type];
    if (!block || !def) return [];
    chain.unshift(block);
    if (def.component === 'feed') return chain;
    cable = cableInto(graph, { block: block.id, port: 'image' });
  }
  return [];
}

function formatNumber(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

export function generateSketch(
  graph: Graph,
  registry: Registry,
  options: GenerateOptions = {},
): GeneratedSketch {
  const canvasWidth = options.canvasWidth ?? 640;
  const canvasHeight = options.canvasHeight ?? 480;
  const results = graph.blocks.find((b) => registry[b.type]?.component === 'results');
  const chain = results ? imageChain(graph, registry, results) : [];
  const feed = chain[0];
  const modifiers = chain.slice(1);
  const modDef = (block: BlockInstance) => registry[block.type] as ModifierDefinition;

  // Axes that drive a parameter of a Modifier in the chain, and the Input values they read.
  const axes: BlockInstance[] = [];
  for (const mod of modifiers) {
    for (const param of activeParams(modDef(mod), mod)) {
      const cable = cableInto(graph, { block: mod.id, port: param.id });
      const axis = cable && findBlock(graph, cable.from.block);
      if (axis && !axes.includes(axis)) axes.push(axis);
    }
  }
  const inputPorts = new Map<BlockInstance, string[]>();
  for (const axis of axes) {
    const cable = cableInto(graph, { block: axis.id, port: 'in' });
    const input = cable && findBlock(graph, cable.from.block);
    if (!cable || !input) continue;
    const ports = inputPorts.get(input) ?? [];
    if (!ports.includes(cable.from.port)) ports.push(cable.from.port);
    inputPorts.set(input, ports);
  }
  const inputs = graph.blocks.filter((b) => inputPorts.has(b)); // keep graph order

  // Implementations in use: each function is written once, owned by every block using it.
  interface UsedFunction {
    fn: SourceFunction;
    runOn: 'pixels' | 'shader';
    owners: string[];
  }
  const used = new Map<string, UsedFunction>();
  for (const mod of modifiers) {
    const def = modDef(mod);
    const runOn = resolveRunOn(def, mod);
    const fn = implementationsOf(def, mod)[runOn] as SourceFunction;
    const entry = used.get(fn.functionName) ?? { fn, runOn, owners: [] };
    entry.owners.push(mod.id);
    used.set(fn.functionName, entry);
  }
  const shaders = [...used.values()].filter((u) => u.runOn === 'shader');
  const shaderVar = (u: UsedFunction) => shaderVariable(u.fn);

  // Names: reserve JS, p5 and sketch names, plus the functions and shader variables in use.
  const taken = reservedNames();
  for (const u of used.values()) taken.add(u.fn.functionName);
  for (const u of shaders) taken.add(shaderVar(u));
  const names: Record<string, string> = {};
  for (const block of [...(feed ? [feed] : []), ...inputs, ...axes, ...modifiers]) {
    names[block.id] = uniqueName(block.label, taken);
  }
  if (results) names[results.id] = 'results';

  // Each block's lines, by section.
  const parts: { id: string; lines: CodeLines }[] = [];
  for (const input of inputs) {
    const def = registry[input.type];
    if (def?.component !== 'input') continue;
    parts.push({
      id: input.id,
      lines: def.code.lines(names[input.id] as string, input, inputPorts.get(input) ?? []),
    });
  }
  for (const axis of axes) {
    const def = registry[axis.type];
    if (def?.component !== 'axis') continue;
    const cable = cableInto(graph, { block: axis.id, port: 'in' });
    const input = cable && findBlock(graph, cable.from.block);
    const inputDef = input && registry[input.type];
    let source: CodeSource | null = null;
    if (cable && input && inputDef?.component === 'input') {
      const inputName = names[input.id] as string;
      source = {
        variable: inputDef.code.variable(inputName, cable.from.port),
        description: `${inputName} ${cable.from.port}`,
        range: inputDef.code.range(cable.from.port),
      };
    }
    parts.push({ id: axis.id, lines: def.code(names[axis.id] as string, axis, source) });
  }
  if (feed) {
    const def = registry[feed.type];
    if (def?.component === 'feed') {
      parts.push({ id: feed.id, lines: def.code(names[feed.id] as string, feed) });
    }
  }
  // Consecutive Shader steps share the GPU: the image goes up before the first and comes
  // back after the last, not around every step.
  const onShader = (mod: BlockInstance | undefined) =>
    mod !== undefined && resolveRunOn(modDef(mod), mod) === 'shader';
  modifiers.forEach((mod, i) => {
    const run = { first: !onShader(modifiers[i - 1]), last: !onShader(modifiers[i + 1]) };
    parts.push({ id: mod.id, lines: modifierLines(graph, mod, modDef(mod), names, run) });
  });
  if (results) {
    const def = registry[results.type];
    if (def?.component === 'results') {
      parts.push({ id: results.id, lines: def.code(chain.length > 0) });
    }
  }

  // Assemble the sketch.
  const w = new Writer();
  const { workingWidth, workingHeight } = graph.settings;
  w.add(`// Made with the Interactive Camera Cookbook · p5.js ${P5_VERSION}`);
  w.add(`let W = ${workingWidth}; // working width`);
  w.add(`let H = ${workingHeight}; // working height`);
  for (const part of parts) w.addAll(part.lines.globals, [part.id]);
  if (feed) w.add('let frame; // the image passed from modifier to modifier');
  if (shaders.length > 0) {
    w.add('let gpu; // a drawing surface on the graphics card, where shaders run');
    w.add('let gpuFrame; // one image reused to send each frame to the graphics card');
    for (const u of shaders) w.add(`let ${shaderVar(u)};`, u.owners);
  }
  w.add('');
  // Loading a file waits with `await`, which needs an async setup (p5 2.x waits for it).
  const asyncSetup = parts.some((part) => part.lines.asyncSetup);
  w.add(asyncSetup ? 'async function setup() {' : 'function setup() {');
  w.add(`  createCanvas(${canvasWidth}, ${canvasHeight});`);
  w.add('  pixelDensity(1);');
  for (const part of parts) w.addAll(part.lines.setup, [part.id], '  ');
  if (shaders.length > 0) {
    const owners = shaders.flatMap((u) => u.owners);
    w.add('  // MODIFIERS: set up the graphics card and build each shader once', owners);
    w.add('  gpu = createGraphics(W, H, WEBGL);', owners);
    w.add('  gpu.pixelDensity(1);', owners);
    w.add('  gpuFrame = createImage(W, H);', owners);
    for (const u of shaders) {
      w.add(`  ${shaderVar(u)} = gpu.buildFilterShader(${u.fn.functionName});`, u.owners);
    }
  }
  w.add('}');
  w.add('');
  w.add('function draw() {');
  const drawParts = parts.filter((part) => part.lines.draw && part.lines.draw.length > 0);
  drawParts.forEach((part, i) => {
    if (i > 0) w.add('');
    w.addAll(part.lines.draw, [part.id], '  ');
  });
  w.add('}');
  for (const part of parts) {
    if (!part.lines.functions?.length) continue;
    w.add('');
    w.addAll(part.lines.functions, [part.id]);
  }
  for (const u of used.values()) {
    w.add('');
    w.addAll(u.fn.source.trimEnd().split('\n'), u.owners);
  }

  return {
    code: w.lines.map((line) => line.text).join('\n') + '\n',
    lineOwners: w.lines.map((line) => line.owners),
    names,
  };
}

/**
 * The lines for one Modifier: its comment, then its call (Pixels) or shader steps (Shader).
 * `run` says whether this Shader step starts or ends a run of Shader steps.
 */
function modifierLines(
  graph: Graph,
  block: BlockInstance,
  def: ModifierDefinition,
  names: Record<string, string>,
  run: { first: boolean; last: boolean },
): CodeLines {
  const args: string[] = [];
  const descriptions: string[] = [];
  const params = activeParams(def, block);
  for (const param of params) {
    const cable = cableInto(graph, { block: block.id, port: param.id });
    const axisName = cable && names[cable.from.block];
    if (axisName) {
      args.push(axisExpression(param, axisName));
      descriptions.push(
        `${param.label} from ${formatNumber(param.min)} to ${formatNumber(param.max)}, controlled by ${axisName}`,
      );
    } else {
      const value = formatNumber(paramValue(param, block, undefined));
      args.push(value);
      descriptions.push(`${param.label} ${value}`);
    }
  }
  const name = names[block.id] as string;
  const runOn = resolveRunOn(def, block);
  const impl = implementationsOf(def, block);
  const kind = variantOf(def, block);
  const what = kind ? `${kind.label.toLowerCase()}, ` : '';
  if (runOn === 'pixels') {
    const fn = impl.pixels as SourceFunction;
    return {
      draw: [
        `// MODIFIER: ${name}, ${what}${descriptions.join(', ')}`,
        `${fn.functionName}(frame, ${args.join(', ')});`,
      ],
    };
  }
  const shader = shaderVariable(impl.shader as SourceFunction);
  return {
    draw: [
      `// MODIFIER: ${name} on the graphics card, ${what}${descriptions.join(', ')}`,
      ...(run.first
        ? ['gpuFrame.set(0, 0, frame);', 'gpu.clear();', 'gpu.image(gpuFrame, -W / 2, -H / 2);']
        : []),
      ...params.map((param, i) => `${shader}.setUniform('${param.id}', ${args[i]});`),
      `gpu.filter(${shader});`,
      ...(run.last ? ['frame = gpu.get();'] : []),
    ],
  };
}

/** How a parameter reads its Axis: `axis1` for a 0..1 parameter, else map() (and floor()). */
function axisExpression(param: ParamDef, axisName: string): string {
  const mapped =
    param.min === 0 && param.max === 1
      ? axisName
      : `map(${axisName}, 0, 1, ${formatNumber(param.min)}, ${formatNumber(param.max)})`;
  return param.integer ? `floor(${mapped})` : mapped;
}
