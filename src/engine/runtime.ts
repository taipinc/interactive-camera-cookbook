// The preview engine's core: per-block instances, lifecycle, and the fixed frame order.
// It knows nothing about p5 directly; the p5 side lives in engine.ts and is passed in as
// FrameServices. That keeps this file unit-testable with stub blocks.
import { cableInto, topologicalOrder } from '../graph/graph.ts';
import type { BlockInstance, Graph } from '../graph/types.ts';
import {
  resolveRunOn,
  type BlockDefinition,
  type EngineContext,
  type EngineImage,
  type ModifierDefinition,
  type ParamDef,
  type Registry,
  type SourceFunction,
  type ValueRange,
} from '../blocks/types.ts';

/** Engine services a frame needs beyond what blocks get. */
export interface FrameServices extends EngineContext {
  /** Copy one working-size image into another. */
  copyInto(source: EngineImage, target: EngineImage): void;
  /** Run a pixel function on `image` in place, with parameter values in declared order. */
  runPixels(fn: SourceFunction, image: EngineImage, args: number[]): void;
  /** Run a strands filter on `image` in place, setting each parameter as a uniform. */
  runShader(fn: SourceFunction, image: EngineImage, uniforms: Record<string, number>): void;
  /** False when the browser has no WebGL: Shader Modifiers then run on Pixels. */
  shaderAvailable: boolean;
}

interface ModifierState {
  out: EngineImage | null;
}

interface Instance {
  type: string;
  def: BlockDefinition;
  state: unknown;
}

/** What one frame computed, for thumbnails and readouts (stage 4) and for tests. */
export interface FrameResult {
  inputValues: Map<string, Record<string, number>>;
  inputRanges: Map<string, Record<string, ValueRange>>;
  axisValues: Map<string, number>;
  images: Map<string, EngineImage | null>;
}

/** A parameter's value this frame: from its connected Axis, else its manual value or default. */
export function paramValue(
  param: ParamDef,
  block: BlockInstance,
  axisValue: number | undefined,
): number {
  let value: number;
  if (axisValue !== undefined) {
    value = param.min + axisValue * (param.max - param.min);
  } else {
    const manual = block.params?.[param.id];
    value = typeof manual === 'number' ? manual : param.default;
    value = Math.min(param.max, Math.max(param.min, value));
  }
  return param.integer ? Math.floor(value) : value;
}

export class Runtime {
  private graph: Graph = {
    schemaVersion: 1,
    settings: { workingWidth: 0, workingHeight: 0 },
    blocks: [],
    cables: [],
  };
  private instances = new Map<string, Instance>();
  /** How many times each block id has run `setup`. Used to prove the camera doesn't restart. */
  readonly setupCounts = new Map<string, number>();

  constructor(private readonly registry: Registry) {}

  /**
   * Switches to a new graph. Blocks that still exist (same id and type) keep their instance and
   * state: only new blocks run `setup`, and only removed blocks run `teardown`.
   */
  sync(graph: Graph, ctx: EngineContext): void {
    const wanted = new Map(graph.blocks.map((block) => [block.id, block]));
    for (const [id, instance] of this.instances) {
      const block = wanted.get(id);
      if (!block || block.type !== instance.type) this.teardown(id, instance);
    }
    for (const block of graph.blocks) {
      if (this.instances.has(block.id)) continue;
      const def = this.registry[block.type];
      if (!def) continue; // validation reports unknown types; the engine just skips them
      this.instances.set(block.id, {
        type: block.type,
        def,
        state: this.setupBlock(def, block, ctx),
      });
      this.setupCounts.set(block.id, (this.setupCounts.get(block.id) ?? 0) + 1);
    }
    this.graph = graph;
  }

  private setupBlock(def: BlockDefinition, block: BlockInstance, ctx: EngineContext): unknown {
    switch (def.component) {
      case 'feed':
      case 'input':
      case 'axis':
        return def.setup(ctx, block);
      case 'modifier':
        return { out: null } satisfies ModifierState;
      case 'results':
        return null;
    }
  }

  private teardown(id: string, instance: Instance): void {
    const def = instance.def;
    if (def.component === 'feed' || def.component === 'input' || def.component === 'axis') {
      def.teardown?.(instance.state as never);
    }
    this.instances.delete(id);
  }

  /** Tears down every block (when the engine stops). */
  destroy(): void {
    for (const [id, instance] of this.instances) this.teardown(id, instance);
  }

  /**
   * Runs one frame in the fixed order from SPEC.md: update Inputs → compute Axes → (Feeds make
   * their images) → run Modifiers in graph order → draw Results.
   */
  frame(ctx: FrameServices): FrameResult {
    const graph = this.graph;
    const order = topologicalOrder(graph)
      .map((id) => graph.blocks.find((block) => block.id === id) as BlockInstance)
      .filter((block) => this.instances.has(block.id));
    const ofComponent = (component: BlockDefinition['component']) =>
      order.filter((block) => this.instances.get(block.id)?.def.component === component);

    const result: FrameResult = {
      inputValues: new Map(),
      inputRanges: new Map(),
      axisValues: new Map(),
      images: new Map(),
    };

    for (const block of ofComponent('input')) {
      const { def, state } = this.instances.get(block.id) as Instance;
      if (def.component !== 'input') continue;
      result.inputValues.set(block.id, def.update(ctx, state as never, block));
      result.inputRanges.set(block.id, def.ranges(ctx, block));
    }

    for (const block of ofComponent('axis')) {
      const { def, state } = this.instances.get(block.id) as Instance;
      if (def.component !== 'axis') continue;
      const cable = cableInto(graph, { block: block.id, port: 'in' });
      const raw = cable && result.inputValues.get(cable.from.block)?.[cable.from.port];
      const range = cable && result.inputRanges.get(cable.from.block)?.[cable.from.port];
      result.axisValues.set(block.id, def.compute(state as never, block, raw, range));
    }

    for (const block of ofComponent('feed')) {
      const { def, state } = this.instances.get(block.id) as Instance;
      if (def.component !== 'feed') continue;
      result.images.set(block.id, def.update(ctx, state as never, block));
    }

    for (const block of ofComponent('modifier')) {
      const instance = this.instances.get(block.id) as Instance;
      result.images.set(block.id, this.runModifier(ctx, block, instance, result));
    }

    for (const block of ofComponent('results')) {
      const { def } = this.instances.get(block.id) as Instance;
      if (def.component !== 'results') continue;
      def.draw(ctx, this.upstreamImage(block.id, result));
    }

    return result;
  }

  private upstreamImage(blockId: string, result: FrameResult): EngineImage | null {
    const cable = cableInto(this.graph, { block: blockId, port: 'image' });
    return (cable && result.images.get(cable.from.block)) ?? null;
  }

  private runModifier(
    ctx: FrameServices,
    block: BlockInstance,
    instance: Instance,
    result: FrameResult,
  ): EngineImage | null {
    const def = instance.def as ModifierDefinition;
    const state = instance.state as ModifierState;
    const input = this.upstreamImage(block.id, result);
    if (!input) return null; // no image coming in: pass nothing

    state.out ??= ctx.createImage();
    ctx.copyInto(input, state.out);

    const values = def.params.map((param) => {
      const cable = cableInto(this.graph, { block: block.id, port: param.id });
      const axis = cable ? result.axisValues.get(cable.from.block) : undefined;
      return paramValue(param, block, axis);
    });

    let runOn = resolveRunOn(def, block);
    if (runOn === 'shader' && !ctx.shaderAvailable) runOn = 'pixels'; // no WebGL: never break
    if (runOn === 'pixels' && def.implementations.pixels) {
      ctx.runPixels(def.implementations.pixels, state.out, values);
    } else if (runOn === 'shader' && def.implementations.shader) {
      const uniforms: Record<string, number> = {};
      def.params.forEach((param, i) => (uniforms[param.id] = values[i] as number));
      ctx.runShader(def.implementations.shader, state.out, uniforms);
    }
    return state.out;
  }
}
