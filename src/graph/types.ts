// The graph as saved: plain JSON, versioned. See SPEC.md "Components and contracts".

export const SCHEMA_VERSION = 1;

export type ComponentType = 'feed' | 'input' | 'axis' | 'modifier' | 'results';

export interface PortRef {
  block: string;
  port: string;
}

export interface Cable {
  from: PortRef; // an output port
  to: PortRef; // an input port
}

export interface BlockInstance {
  id: string;
  type: string;
  label: string;
  /** Manual parameter values (Modifiers). Missing values use the parameter's default. */
  params?: Record<string, number>;
  /** Block-specific settings, read by the block's definition with its own defaults. */
  settings?: Record<string, unknown>;
}

export interface GraphSettings {
  workingWidth: number;
  workingHeight: number;
}

export interface Graph {
  schemaVersion: typeof SCHEMA_VERSION;
  settings: GraphSettings;
  blocks: BlockInstance[];
  cables: Cable[];
}

export const WORKING_SIZES: readonly GraphSettings[] = [
  { workingWidth: 160, workingHeight: 120 },
  { workingWidth: 320, workingHeight: 240 },
];
