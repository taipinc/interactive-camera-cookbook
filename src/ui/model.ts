// The board's state: the graph plus the selected block, changed only through `reduce`.
// Pure functions, so every editing rule is unit-tested without a browser.
import { connect, disconnect, findBlock, removeBlock } from '../graph/graph.ts';
import type { BlockInstance, Graph, PortRef } from '../graph/types.ts';
import type { ComponentType } from '../graph/types.ts';
import type { Registry } from '../blocks/types.ts';

export interface BoardState {
  graph: Graph;
  selected: string | null;
}

export type Action =
  | { type: 'load'; graph: Graph }
  | { type: 'clear' }
  | { type: 'select'; id: string | null }
  | { type: 'add'; blockType: string }
  | { type: 'remove'; id: string }
  | { type: 'rename'; id: string; label: string }
  | { type: 'setParam'; id: string; param: string; value: number }
  | { type: 'setSetting'; id: string; key: string; value: unknown }
  | { type: 'connect'; from: PortRef; to: PortRef }
  | { type: 'disconnect'; to: PortRef }
  | { type: 'setChainFeed'; feedId: string | null }
  | { type: 'move'; id: string; index: number }
  | { type: 'setWorkingSize'; width: number; height: number };

export function componentOf(registry: Registry, block: BlockInstance): ComponentType | undefined {
  return registry[block.type]?.component;
}

/** Blocks of one component, in column order (their order in the graph). */
export function blocksOf(graph: Graph, registry: Registry, component: ComponentType) {
  return graph.blocks.filter((block) => componentOf(registry, block) === component);
}

/** The Feed that starts the image chain, if any. */
export function chainFeed(graph: Graph, registry: Registry): string | null {
  const results = blocksOf(graph, registry, 'results')[0];
  let id = results?.id;
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    const cable = graph.cables.find((c) => c.to.block === id && c.to.port === 'image');
    if (!cable) return null;
    const block = findBlock(graph, cable.from.block);
    if (!block) return null;
    if (componentOf(registry, block) === 'feed') return block.id;
    id = block.id;
  }
  return null;
}

/**
 * Rebuilds the image cables as one linear chain (SPEC: Chain in v1):
 * feed → Modifiers in column order → Results. With no feed, the first Modifier gets no image.
 */
export function rewireChain(graph: Graph, registry: Registry, feedId: string | null): Graph {
  const isImage = (port: PortRef) => {
    const block = findBlock(graph, port.block);
    const def = block && registry[block.type];
    return def?.outputs.some((p) => p.id === port.port && p.cable === 'image') ?? false;
  };
  const cables = graph.cables.filter((cable) => !isImage(cable.from));
  const chain = [
    ...(feedId && findBlock(graph, feedId) ? [feedId] : []),
    ...blocksOf(graph, registry, 'modifier').map((b) => b.id),
    ...blocksOf(graph, registry, 'results').map((b) => b.id),
  ];
  for (let i = 1; i < chain.length; i++) {
    const from = chain[i - 1] as string;
    const to = chain[i] as string;
    cables.push({ from: { block: from, port: 'image' }, to: { block: to, port: 'image' } });
  }
  return { ...graph, cables };
}

/** The first free `<type><n>` that is neither a block id nor a label. */
export function nextLabel(graph: Graph, type: string): string {
  const used = new Set(graph.blocks.flatMap((b) => [b.id, b.label]));
  let n = 1;
  while (used.has(`${type}${n}`)) n += 1;
  return `${type}${n}`;
}

/** Why a new label can't be used, or null if it can. */
export function labelError(graph: Graph, id: string, label: string): string | null {
  const trimmed = label.trim();
  if (trimmed === '') return 'A name is needed';
  if (trimmed.length > 24) return 'Keep names to 24 characters';
  if (graph.blocks.some((b) => b.id !== id && b.label === trimmed)) {
    return `Another block is called ${trimmed}`;
  }
  return null;
}

function updateBlock(graph: Graph, id: string, change: (b: BlockInstance) => BlockInstance): Graph {
  return { ...graph, blocks: graph.blocks.map((b) => (b.id === id ? change(b) : b)) };
}

export function emptyGraph(graph: Graph, registry: Registry): Graph {
  const results = blocksOf(graph, registry, 'results')[0] ?? {
    id: 'results',
    type: 'results',
    label: 'results',
  };
  return { ...graph, blocks: [results], cables: [] };
}

export function createReducer(registry: Registry) {
  return function reduce(state: BoardState, action: Action): BoardState {
    const { graph } = state;
    switch (action.type) {
      case 'load':
        return { graph: action.graph, selected: null };

      case 'clear':
        return { graph: emptyGraph(graph, registry), selected: null };

      case 'select':
        return { ...state, selected: action.id };

      case 'add': {
        const def = registry[action.blockType];
        if (!def || def.component === 'results') return state;
        const label = nextLabel(graph, action.blockType);
        const block: BlockInstance = { id: label, type: action.blockType, label };
        // Keep Results last so the graph reads in column order.
        const results = graph.blocks.filter((b) => componentOf(registry, b) === 'results');
        const others = graph.blocks.filter((b) => componentOf(registry, b) !== 'results');
        let next: Graph = { ...graph, blocks: [...others, block, ...results] };
        if (def.component === 'modifier')
          next = rewireChain(next, registry, chainFeed(graph, registry));
        if (def.component === 'feed' && !chainFeed(graph, registry)) {
          next = rewireChain(next, registry, block.id);
        }
        return { graph: next, selected: block.id };
      }

      case 'remove': {
        const block = findBlock(graph, action.id);
        if (!block || componentOf(registry, block) === 'results') return state;
        const feed = chainFeed(graph, registry);
        let next = removeBlock(graph, action.id);
        // Keep the chain joined; if its Feed went, use the first remaining Feed.
        const fallback = blocksOf(next, registry, 'feed')[0]?.id ?? null;
        next = rewireChain(next, registry, feed === action.id ? fallback : feed);
        return {
          graph: next,
          selected: state.selected === action.id ? null : state.selected,
        };
      }

      case 'rename': {
        if (labelError(graph, action.id, action.label)) return state;
        const label = action.label.trim();
        return { ...state, graph: updateBlock(graph, action.id, (b) => ({ ...b, label })) };
      }

      case 'setParam':
        return {
          ...state,
          graph: updateBlock(graph, action.id, (b) => ({
            ...b,
            params: { ...b.params, [action.param]: action.value },
          })),
        };

      case 'setSetting':
        return {
          ...state,
          graph: updateBlock(graph, action.id, (b) => ({
            ...b,
            settings: { ...b.settings, [action.key]: action.value },
          })),
        };

      case 'connect': {
        const result = connect(graph, registry, action.from, action.to);
        return result.ok ? { ...state, graph: result.value } : state;
      }

      case 'disconnect':
        return { ...state, graph: disconnect(graph, action.to) };

      case 'move': {
        // Reorder a Modifier within its column; the image chain follows the new order.
        const block = findBlock(graph, action.id);
        if (!block || componentOf(registry, block) !== 'modifier') return state;
        const mods = blocksOf(graph, registry, 'modifier').filter((b) => b.id !== block.id);
        const index = Math.max(0, Math.min(mods.length, action.index));
        mods.splice(index, 0, block);
        let i = 0;
        const blocks = graph.blocks.map((b) =>
          componentOf(registry, b) === 'modifier' ? (mods[i++] as BlockInstance) : b,
        );
        const next = rewireChain({ ...graph, blocks }, registry, chainFeed(graph, registry));
        return { ...state, graph: next };
      }

      case 'setChainFeed':
        return { ...state, graph: rewireChain(graph, registry, action.feedId) };

      case 'setWorkingSize':
        return {
          ...state,
          graph: {
            ...graph,
            settings: { workingWidth: action.width, workingHeight: action.height },
          },
        };
    }
  };
}
