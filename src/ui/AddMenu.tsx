import { useEffect, useRef, useState } from 'react';
import type { BlockDefinition } from '../blocks/types.ts';
import { Example } from './Example.tsx';

interface Props {
  definitions: BlockDefinition[];
  columnName: string;
  onAdd(type: string): void;
}

/** "Add +" at the end of a column, opening the list of block types for that column. */
export function AddMenu({ definitions, columnName, onAdd }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (event instanceof MouseEvent && root.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div className="add" ref={root}>
      <button
        type="button"
        className="add-button"
        aria-expanded={open}
        aria-label={`Add to ${columnName}`}
        onClick={() => setOpen(!open)}
      >
        Add +
      </button>
      {open && (
        <ul className="add-menu" role="menu" aria-label={`${columnName} blocks`}>
          {definitions.map((def) => (
            <li key={def.type} role="none">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onAdd(def.type);
                  setOpen(false);
                }}
              >
                <Example def={def} />
                <span className="add-text">
                  <span className="add-name">{def.name}</span>
                  <span className="add-description">{def.description}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
