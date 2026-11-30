import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Registry } from '../blocks/types.ts';
import type { Engine } from '../engine/engine.ts';
import type { ComponentType, Graph } from '../graph/types.ts';
import { AddMenu } from './AddMenu.tsx';
import { Card } from './Card.tsx';
import { blocksOf } from './model.ts';

interface Props {
  component: Exclude<ComponentType, 'results'>;
  title: string;
  graph: Graph;
  registry: Registry;
  engine: Engine | null;
  selected: string | null;
  onSelect(id: string): void;
  onAdd(type: string): void;
  /** Modifiers only: move a block to `index` among the other Modifiers. */
  onMove?(id: string, index: number): void;
}

interface Reorder {
  id: string;
  dy: number;
  index: number;
}

/** How far the pointer moves before a press on a Modifier card becomes a reorder drag. */
const DRAG_THRESHOLD = 5;

export function Column(props: Props) {
  const { component, title, graph, registry, engine, selected, onSelect, onAdd, onMove } = props;
  const blocks = blocksOf(graph, registry, component);
  const definitions = Object.values(registry).filter((def) => def.component === component);
  const list = useRef<HTMLUListElement>(null);
  const [reorder, setReorder] = useState<Reorder | null>(null);
  const justDragged = useRef(false);

  const startReorder = (id: string, event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!onMove || event.button !== 0 || blocks.length < 2) return;
    const startY = event.clientY;
    const items = Array.from(list.current?.children ?? []) as HTMLElement[];
    const others = items.filter((item) => item.dataset.item !== id);
    let current: Reorder | null = null;

    const move = (e: PointerEvent) => {
      const dy = e.clientY - startY;
      if (!current && Math.abs(dy) < DRAG_THRESHOLD) return;
      const index = others.filter((item) => {
        const rect = item.getBoundingClientRect();
        return rect.top + rect.height / 2 < e.clientY;
      }).length;
      current = { id, dy, index };
      setReorder(current);
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (current) {
        // The click that follows this pointerup is not a selection.
        justDragged.current = true;
        window.setTimeout(() => (justDragged.current = false), 0);
        onMove(id, current.index);
      }
      setReorder(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  // Where the dragged card would land: a line before the card now at that place.
  const others = reorder ? blocks.filter((b) => b.id !== reorder.id) : [];
  const markBefore = reorder ? others[reorder.index]?.id : undefined;
  const markAfterLast = reorder && reorder.index >= others.length ? others.at(-1)?.id : undefined;

  return (
    <section className={`column column-${component}`} aria-label={title}>
      <h2 className="column-title">{title}</h2>
      <ul className="column-blocks" ref={list}>
        {blocks.map((block) => {
          const dragging = reorder?.id === block.id;
          const marks = [
            dragging && 'dragging',
            markBefore === block.id && 'drop-before',
            markAfterLast === block.id && 'drop-after',
          ].filter(Boolean);
          return (
            <li key={block.id} data-item={block.id} className={marks.join(' ') || undefined}>
              <Card
                block={block}
                graph={graph}
                registry={registry}
                engine={engine}
                selected={selected === block.id}
                onSelect={() => {
                  if (!justDragged.current) onSelect(block.id);
                }}
                onCardPointerDown={onMove ? (e) => startReorder(block.id, e) : undefined}
                style={dragging ? { transform: `translateY(${reorder.dy}px)` } : undefined}
              />
            </li>
          );
        })}
      </ul>
      <AddMenu definitions={definitions} columnName={title} onAdd={onAdd} />
    </section>
  );
}
