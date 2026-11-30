import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';
import type { Registry } from '../blocks/types.ts';
import type { Engine } from '../engine/engine.ts';
import { cableInto } from '../graph/graph.ts';
import type { BlockInstance, Graph } from '../graph/types.ts';
import { Readout, Thumbnail } from './Live.tsx';
import { portsOf, type PortSpec } from './ports.ts';
import { cardSummary } from './summary.ts';

interface Props {
  block: BlockInstance;
  graph: Graph;
  registry: Registry;
  engine: Engine | null;
  selected: boolean;
  onSelect(): void;
  /** Modifier cards: pointer down on the card body starts a reorder drag. */
  onCardPointerDown?(event: ReactPointerEvent<HTMLButtonElement>): void;
  className?: string;
  style?: CSSProperties;
}

/** Whether a port has a cable on it. */
function connected(graph: Graph, blockId: string, port: PortSpec): boolean {
  return port.direction === 'in'
    ? Boolean(cableInto(graph, { block: blockId, port: port.id }))
    : graph.cables.some((c) => c.from.block === blockId && c.from.port === port.id);
}

/** A port dot on a card's edge. Cables are dragged from and to these (see CableLayer). */
export function Port({
  blockId,
  port,
  isConnected,
}: {
  blockId: string;
  port: PortSpec;
  isConnected: boolean;
}) {
  return (
    <span
      className="port"
      data-port={`${blockId}:${port.id}`}
      data-direction={port.direction}
      data-kind={port.kind}
      data-side={port.side}
      data-connected={isConnected}
      title={port.title}
      style={{ '--at': port.at } as CSSProperties}
    >
      {port.label && <span className="port-label">{port.label}</span>}
    </span>
  );
}

/** A block on the board: its name, a live thumbnail or readout, one short value, its ports. */
export function Card({
  block,
  graph,
  registry,
  engine,
  selected,
  onSelect,
  onCardPointerDown,
  className,
  style,
}: Props) {
  const def = registry[block.type];
  if (!def) return null;
  const summary = cardSummary(graph, registry, block);
  const hasImage = def.component === 'feed' || def.component === 'modifier';
  return (
    <div
      className={`card${className ? ` ${className}` : ''}`}
      data-block={block.id}
      data-selected={selected}
      style={style}
    >
      <button
        type="button"
        className="card-select"
        aria-pressed={selected}
        onClick={onSelect}
        onPointerDown={onCardPointerDown}
      >
        <span className="card-name">{block.label}</span>
      </button>
      {hasImage ? (
        <Thumbnail engine={engine} blockId={block.id} />
      ) : (
        <Readout engine={engine} blockId={block.id} def={def} />
      )}
      {summary && <span className="card-value">{summary}</span>}
      {portsOf(def, block).map((port) => (
        <Port
          key={`${port.direction}:${port.id}`}
          blockId={block.id}
          port={port}
          isConnected={connected(graph, block.id, port)}
        />
      ))}
    </div>
  );
}
