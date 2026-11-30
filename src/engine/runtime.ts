// The preview engine's core: per-block instances, lifecycle, and the fixed frame order.
// It knows nothing about p5 directly; the p5 side lives in engine.ts and is passed in as
// FrameServices. That keeps this file unit-testable with stub blocks.
import { cableInto, topologicalOrder } from '../graph/graph.ts';
import type { BlockInstance, Graph } from '../graph/types.ts';
import {
  activeParams,
  implementationsOf,
  resolveRunOn,
  type BlockDefinition,
  type EngineContext,
  type EngineImage,
  type ModifierDefinition,
  type ParamDef,
  type Registry,
  type SourceFunction,
  type ValueRange,
  type EngineDrawable,
} from '../blocks/types.ts';

/** Engine services a frame needs beyond what blocks get. */
export interface FrameServices extends EngineContext {
  /** Copy one working-size image into another. */
  copyInto(source: EngineImage, target: EngineImage): void;
  /** Run a pixel function on `image` in place, with parameter values in declared order. */
  runPixels(fn: SourceFunction, image: EngineImage, args: number[]): void;
  /** Run a strands filter on `image` in place (upload, filter, download in one step). */
  runShader(fn: SourceFunction, image: EngineImage, uniforms: Record<string, number>): void;
  /** False when the browser has no WebGL: Shader Modifiers then run on Pixels. */
  shaderAvailable: boolean;
  /** The GPU surface, so consecutive Shader steps can stay on the graphics card. */
  gpu: GpuServices;
  /** Thumbnails to draw this frame, if any. */
  thumbnails?: ThumbnailSink;
}

export interface ThumbnailSink {
  wants(blockId: string): boolean;
  draw(blockId: string, image: EngineDrawable): void;
}

/** One GPU surface that Shader steps filter in place. */
export interface GpuServices {
  /** Put a CPU image on the GPU surface. False when WebGL fails (then use Pixels). */
  upload(image: EngineImage): boolean;
  /** Filter whatever is on the GPU surface, setting each parameter as a uniform. */
  filter(fn: SourceFunction, uniforms: Record<string, number>): void;
  /** Bring the GPU surface back into a CPU image (slow: the CPU waits for the GPU). */
  download(target: EngineImage): void;
  /** The GPU image as something Results or a thumbnail can draw without bringing it back. */
  surface(): EngineDrawable;
}

interface ModifierState {
  out: EngineImage | null;
}

interface Instance {
  type: string;
  def: BlockDefinition;
  state: unknown;
}

/** What one frame computed, for readouts and for tests. */
export interface FrameResult {
  inputValues: Map<string, Record<string, number>>;
  inputRanges: Map<string, Record<string, ValueRange>>;
  axisValues: Map<string, number>;
  /** CPU images by block. A Shader output that never left the GPU is missing here. */
  images: Map<string, EngineImage | null>;
  /** The block whose output is on the GPU surface (and maybe not yet on the CPU). */
  gpuOnly: string | null;
  /** How many times an image moved CPU → GPU and GPU → CPU this frame. */
  transfers: { up: number; down: number };
  /** Messages from Feeds that can't show what they should, by block. */
  problems: Map<string, string>;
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
      gpuOnly: null,
      transfers: { up: 0, down: 0 },
      problems: new Map(),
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
      const image = def.update(ctx, state as never, block);
      const problem = def.problem?.(state as never);
      if (problem) result.problems.set(block.id, problem);
      result.images.set(block.id, image);
      if (image) this.thumbnail(ctx, block.id, image);
    }

    for (const block of ofComponent('modifier')) {
      this.runModifier(ctx, block, this.instances.get(block.id) as Instance, result);
    }

    for (const block of ofComponent('results')) {
      const { def } = this.instances.get(block.id) as Instance;
      if (def.component !== 'results') continue;
      // After Shader steps, Results draws straight from the GPU: no need to bring it back.
      const fromGpu = result.gpuOnly !== null && this.sourceOf(block.id) === result.gpuOnly;
      const image = fromGpu ? ctx.gpu.surface() : this.upstreamImage(block.id, result);
      def.draw(ctx, image);
    }

    return result;
  }

  /** The CPU image coming into `blockId`, if any. */
  private upstreamImage(blockId: string, result: FrameResult): EngineImage | null {
    const source = this.sourceOf(blockId);
    return (source !== null && result.images.get(source)) || null;
  }

  /** The block whose image comes into `blockId`, if any. */
  private sourceOf(blockId: string): string | null {
    return cableInto(this.graph, { block: blockId, port: 'image' })?.from.block ?? null;
  }

  /** Blocks that take `blockId`'s image. */
  private consumersOf(blockId: string): string[] {
    return this.graph.cables
      .filter((cable) => cable.from.block === blockId && cable.from.port === 'image')
      .map((cable) => cable.to.block);
  }

  /**
   * Copies the image on the GPU back to the CPU (into its block's own buffer). With `keep`, the
   * GPU copy stays usable by the next Shader step.
   */
  private download(ctx: FrameServices, result: FrameResult, keep = false): void {
    const id = result.gpuOnly;
    if (id === null) return;
    if (!result.images.has(id)) {
      const state = this.instances.get(id)?.state as ModifierState;
      state.out ??= ctx.createImage();
      ctx.gpu.download(state.out);
      result.transfers.down += 1;
      result.images.set(id, state.out);
    }
    if (!keep) result.gpuOnly = null;
  }

  private thumbnail(ctx: FrameServices, blockId: string, image: EngineImage): void {
    if (ctx.thumbnails?.wants(blockId)) ctx.thumbnails.draw(blockId, image);
  }

  private runModifier(
    ctx: FrameServices,
    block: BlockInstance,
    instance: Instance,
    result: FrameResult,
  ): void {
    const def = instance.def as ModifierDefinition;
    const state = instance.state as ModifierState;
    const source = this.sourceOf(block.id);
    const onGpu = source !== null && source === result.gpuOnly;
    if (!onGpu && !this.upstreamImage(block.id, result)) {
      result.images.set(block.id, null); // no image coming in: pass nothing
      return;
    }

    const params = activeParams(def, block);
    const impl = implementationsOf(def, block);
    const values = params.map((param) => {
      const cable = cableInto(this.graph, { block: block.id, port: param.id });
      const axis = cable ? result.axisValues.get(cable.from.block) : undefined;
      return paramValue(param, block, axis);
    });

    let runOn = resolveRunOn(def, block);
    if (runOn === 'shader' && !ctx.shaderAvailable) runOn = 'pixels'; // no WebGL: never break
    const shader = impl.shader;

    if (runOn === 'shader' && shader) {
      if (onGpu) {
        // Filtering replaces the GPU image, so save a CPU copy if another block also takes it.
        const others = this.consumersOf(source).filter((id) => id !== block.id);
        if (others.length > 0) this.download(ctx, result, true);
      } else {
        this.download(ctx, result); // whatever was on the GPU before is saved first
        if (!ctx.gpu.upload(this.upstreamImage(block.id, result) as EngineImage)) {
          return this.runModifier(ctx, block, instance, result); // WebGL failed: on Pixels now
        }
        result.transfers.up += 1;
      }
      const uniforms: Record<string, number> = {};
      params.forEach((param, i) => (uniforms[param.id] = values[i] as number));
      ctx.gpu.filter(shader, uniforms);
      result.images.delete(block.id);
      result.gpuOnly = block.id;
      // Its thumbnail is drawn from the GPU too.
      if (ctx.thumbnails?.wants(block.id)) ctx.thumbnails.draw(block.id, ctx.gpu.surface());
      return;
    }

    // Pixels: the image must be on the CPU.
    if (onGpu) this.download(ctx, result);
    const input = this.upstreamImage(block.id, result) as EngineImage;
    state.out ??= ctx.createImage();
    ctx.copyInto(input, state.out);
    if (impl.pixels) ctx.runPixels(impl.pixels, state.out, values);
    result.images.set(block.id, state.out);
    this.thumbnail(ctx, block.id, state.out);
  }
}
