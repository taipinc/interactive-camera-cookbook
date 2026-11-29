import type { Registry } from '../blocks/types.ts';
import type { ComponentType, Graph } from '../graph/types.ts';
import { AddMenu } from './AddMenu.tsx';
import { blocksOf } from './model.ts';
import { cardSummary } from './summary.ts';

interface Props {
  component: Exclude<ComponentType, 'results'>;
  title: string;
  graph: Graph;
  registry: Registry;
  selected: string | null;
  onSelect(id: string): void;
  onAdd(type: string): void;
}

export function Column({ component, title, graph, registry, selected, onSelect, onAdd }: Props) {
  const blocks = blocksOf(graph, registry, component);
  const definitions = Object.values(registry).filter((def) => def.component === component);
  return (
    <section className={`column column-${component}`} aria-label={title}>
      <h2 className="column-title">{title}</h2>
      <ul className="column-blocks">
        {blocks.map((block) => {
          const summary = cardSummary(graph, registry, block);
          return (
            <li key={block.id}>
              <button
                type="button"
                className="card"
                aria-pressed={selected === block.id}
                data-block={block.id}
                onClick={() => onSelect(block.id)}
              >
                <span className="card-name">{block.label}</span>
                {summary && <span className="card-value">{summary}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      <AddMenu definitions={definitions} columnName={title} onAdd={onAdd} />
    </section>
  );
}
