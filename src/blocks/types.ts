// The block definition format. Each block type is defined once, in one file, holding its ports,
// parameters, engine behavior and (from stage 2) its code template. See AGENTS.md rule 1.
import type p5 from 'p5';
import type { BlockInstance, ComponentType } from '../graph/types.ts';

export type CableKind = 'image' | 'value';

/**
 * Value cables carry either a raw Input value (`raw`, e.g. mouse x from 0 to width) or a shaped
 * value from 0 to 1 (`unit`, from an Axis). Input → Axis uses raw; Axis → parameter uses unit.
 */
export type Signal = 'raw' | 'unit';

export interface PortDef {
  id: string;
  cable: CableKind;
  signal?: Signal; // value ports only
  /** A value that is only ever 0 or 1 (a button): an Axis can then hold or toggle it. */
  binary?: boolean;
}

export interface ParamDef {
  id: string;
  label: string;
  min: number;
  max: number;
  default: number;
  /** Round down to a whole number (like `floor(map(...))` in the generated code). */
  integer?: boolean;
}

export interface ValueRange {
  min: number;
  max: number;
}

export type EngineImage = p5.Image;

/** What Results and thumbnails can draw: a CPU image, or the GPU surface after Shader steps. */
export type EngineDrawable = p5.Image | p5.Graphics;

/** What the engine gives each block at run time. */
export interface EngineContext {
  p: p5;
  width: number; // working width
  height: number; // working height
  createImage(): EngineImage;
  /** The built-in sample picture at working size (shown when a camera can't be used). */
  sampleImage(): EngineImage;
}

/**
 * Lines a block contributes to the generated sketch, by section. Each list starts with the
 * block's one-line plain-English comment where it has code in that section.
 */
export interface CodeLines {
  globals?: string[]; // top-level `let` declarations
  setup?: string[]; // inside setup()
  draw?: string[]; // inside draw()
  /** Named functions after draw(), e.g. a button's press handler. */
  functions?: string[];
  /** Setup must wait for something (a file loading with `await`), so it becomes async. */
  asyncSetup?: boolean;
}

/** A value an Axis reads, as the generator sees it. */
export interface CodeSource {
  variable: string; // e.g. mouse1X
  description: string; // e.g. "mouse1 x"
  range: [string, string]; // expressions, e.g. ['0', 'width']
}

interface BaseDefinition {
  type: string;
  component: ComponentType;
  name: string;
  description: string;
  inputs: PortDef[];
  outputs: PortDef[];
}

export interface FeedDefinition<S = unknown> extends BaseDefinition {
  component: 'feed';
  setup(ctx: EngineContext, block: BlockInstance): S;
  /** Returns this frame's image at working size, or null when there is none yet. */
  update(ctx: EngineContext, state: S, block: BlockInstance): EngineImage | null;
  teardown?(state: S): void;
  /** A short message when the feed can't show what it should (camera blocked, bad file). */
  problem?(state: S): string | null;
  /** Code template. `name` is the block's variable name; draw lines must set `frame`. */
  code(name: string, block: BlockInstance): CodeLines;
}

export interface InputDefinition<S = unknown> extends BaseDefinition {
  component: 'input';
  setup(ctx: EngineContext, block: BlockInstance): S;
  /** Current raw value of each output port. */
  update(ctx: EngineContext, state: S, block: BlockInstance): Record<string, number>;
  /** Declared range of each output port (may depend on the canvas size). */
  ranges(ctx: EngineContext, block: BlockInstance): Record<string, ValueRange>;
  teardown?(state: S): void;
  code: {
    /** Variable holding one output's value, e.g. `mouse1X`. */
    variable(name: string, port: string): string;
    /** The output's range as code expressions, e.g. ['0', 'width']. */
    range(port: string): [string, string];
    /** Lines for the outputs in use (never for unused ones). */
    lines(name: string, block: BlockInstance, ports: string[]): CodeLines;
  };
}

export interface AxisDefinition<S = unknown> extends BaseDefinition {
  component: 'axis';
  setup(ctx: EngineContext, block: BlockInstance): S;
  /** Turns one raw value into a value from 0 to 1. `raw` is undefined when nothing is connected. */
  compute(
    state: S,
    block: BlockInstance,
    raw: number | undefined,
    sourceRange: ValueRange | undefined,
  ): number;
  teardown?(state: S): void;
  /** Code template: lines that set a variable called `name` to a value from 0 to 1. */
  code(name: string, block: BlockInstance, source: CodeSource | null): CodeLines;
}

/** Source text of a student-facing function, copied as-is into the generated sketch. */
export interface SourceFunction {
  functionName: string;
  source: string;
}

export type RunOn = 'pixels' | 'shader';

/** One or both implementations of the same effect (SPEC: Pixels or Shader). */
export interface Implementations {
  /** Pixel function: `functionName(img, ...active params in declared order)`. */
  pixels?: SourceFunction;
  /** p5.strands filter callback. Reads each active parameter with `let <id> = uniformFloat();`. */
  shader?: SourceFunction;
}

/**
 * A kind of a Modifier chosen in its properties (Blur: box, gaussian…; Mirror: which side).
 * Each kind has its own functions, so a sketch only contains the code for the kind in use.
 */
export interface ModifierVariant {
  id: string;
  label: string;
  implementations: Implementations;
  /** The parameters this kind uses, by id. The others are hidden and ignored. */
  params: string[];
}

// Modifiers need no per-type template: the generator writes the call from the parameters and
// copies the selected implementation's source (SourceFunction) into the sketch.
export interface ModifierDefinition extends BaseDefinition {
  component: 'modifier';
  params: ParamDef[];
  /** The implementations, for a Modifier with a single kind. */
  implementations?: Implementations;
  /** For a Modifier with several kinds: the choice (block setting `variant`); first is default. */
  variants?: { label: string; options: ModifierVariant[] };
}

/** The kind a Modifier block uses, or null for a Modifier with a single kind. */
export function variantOf(def: ModifierDefinition, block: BlockInstance): ModifierVariant | null {
  const options = def.variants?.options;
  if (!options || options.length === 0) return null;
  return options.find((o) => o.id === block.settings?.variant) ?? (options[0] as ModifierVariant);
}

/** The implementations a Modifier block runs, for its chosen kind. */
export function implementationsOf(def: ModifierDefinition, block: BlockInstance): Implementations {
  return variantOf(def, block)?.implementations ?? def.implementations ?? {};
}

/** The parameters a Modifier block uses, in declared order. */
export function activeParams(def: ModifierDefinition, block: BlockInstance): ParamDef[] {
  const variant = variantOf(def, block);
  return variant ? def.params.filter((p) => variant.params.includes(p.id)) : def.params;
}

/** Every implementation set of a Modifier, with the parameters it receives (for tests). */
export function allImplementations(
  def: ModifierDefinition,
): { id: string; implementations: Implementations; params: ParamDef[] }[] {
  if (def.variants) {
    return def.variants.options.map((o) => ({
      id: o.id,
      implementations: o.implementations,
      params: def.params.filter((p) => o.params.includes(p.id)),
    }));
  }
  return [{ id: def.type, implementations: def.implementations ?? {}, params: def.params }];
}

export interface ResultsDefinition extends BaseDefinition {
  component: 'results';
  draw(ctx: EngineContext, image: EngineDrawable | null): void;
  /** Code template. `hasImage` is false when no image reaches Results. */
  code(hasImage: boolean): CodeLines;
}

// Each definition chooses its own state type; the engine treats state as opaque.
/* eslint-disable @typescript-eslint/no-explicit-any */
export type BlockDefinition =
  | FeedDefinition<any>
  | InputDefinition<any>
  | AxisDefinition<any>
  | ModifierDefinition
  | ResultsDefinition;
/* eslint-enable @typescript-eslint/no-explicit-any */

export type Registry = Record<string, BlockDefinition>;

/** All input ports of a definition. A Modifier gets one `unit` value port per parameter. */
export function inputPorts(def: BlockDefinition): PortDef[] {
  if (def.component !== 'modifier') return def.inputs;
  return [
    ...def.inputs,
    ...def.params.map((param): PortDef => ({ id: param.id, cable: 'value', signal: 'unit' })),
  ];
}

/** Which implementation a Modifier block runs: its `runOn` setting if available, else Pixels. */
export function resolveRunOn(def: ModifierDefinition, block: BlockInstance): RunOn {
  const impl = implementationsOf(def, block);
  const wanted = block.settings?.runOn;
  if (wanted === 'shader' && impl.shader) return 'shader';
  if (wanted === 'pixels' && impl.pixels) return 'pixels';
  return impl.pixels ? 'pixels' : 'shader';
}

/** The shader's variable name in a sketch: `invertFilter` → `invertShader`. */
export function shaderVariable(fn: SourceFunction): string {
  return `${fn.functionName.replace(/Filter$/, '')}Shader`;
}
