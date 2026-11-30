// The code panel: the generated sketch, highlighted, kept in step with the board. Selecting a
// block highlights the lines it produced; clicking a line selects its block. The line records
// come from the generator (`lineOwners`), so the panel never guesses from the text.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Registry } from '../blocks/types.ts';
import type { GeneratedSketch } from '../codegen/generate.ts';
import type { ComponentType, Graph } from '../graph/types.ts';
import { highlightLines } from './highlight.ts';

interface Props {
  sketch: GeneratedSketch;
  graph: Graph;
  registry: Registry;
  selected: string | null;
  onSelect(id: string): void;
}

type CopyState = 'idle' | 'copied' | 'failed';

/** Copies text, with a fallback for browsers that block the Clipboard API (e.g. plain http). */
async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    // Fall through to the older way.
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  if (!ok) throw new Error('Copy was blocked');
}

export function CodePanel({ sketch, graph, registry, selected, onSelect }: Props) {
  const scroller = useRef<HTMLPreElement>(null);
  const [copy, setCopy] = useState<CopyState>('idle');
  const copyTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  const componentOf = useMemo(() => {
    const map = new Map<string, ComponentType>();
    for (const block of graph.blocks) {
      const def = registry[block.type];
      if (def) map.set(block.id, def.component);
    }
    return map;
  }, [graph, registry]);

  const lines = useMemo(() => {
    const byName = new Map<string, ComponentType>();
    for (const [id, name] of Object.entries(sketch.names)) {
      const component = componentOf.get(id);
      if (component && component !== 'results') byName.set(name, component);
    }
    return highlightLines(sketch.code, byName).slice(0, sketch.lineOwners.length);
  }, [sketch, componentOf]);

  const ownsAny = selected !== null && sketch.lineOwners.some((o) => o.includes(selected));
  const selectedBlock = selected ? graph.blocks.find((b) => b.id === selected) : undefined;

  // Bring the selected block's first line into view, scrolling only the panel, never the page.
  useEffect(() => {
    const box = scroller.current;
    if (!box || !selected) return;
    const first = box.querySelector<HTMLElement>('.code-line[data-highlight="true"]');
    if (!first) return;
    const top = first.offsetTop;
    const bottom = top + first.offsetHeight;
    if (top < box.scrollTop || bottom > box.scrollTop + box.clientHeight) {
      box.scrollTop = Math.max(0, top - box.clientHeight / 4);
    }
  }, [selected, sketch]);

  const onLineClick = (owners: string[]) => {
    if (owners.length === 0) return;
    if (window.getSelection()?.toString()) return; // selecting text to copy, not clicking
    // A line shared by several blocks (one pixel function for two Pixelates) selects each in turn.
    const at = selected ? owners.indexOf(selected) : -1;
    onSelect(owners[(at + 1) % owners.length] as string);
  };

  const onCopy = async () => {
    window.clearTimeout(copyTimer.current);
    try {
      await copyText(sketch.code);
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
    copyTimer.current = window.setTimeout(() => setCopy('idle'), 2000);
  };

  return (
    <section className="code" aria-label="Generated code">
      <div className="code-head">
        <h2 className="code-title">p5.js sketch</h2>
        {selectedBlock && !ownsAny && (
          <p className="code-note">{selectedBlock.label} adds no code yet: nothing uses it.</p>
        )}
        <button type="button" className="code-copy" onClick={onCopy}>
          {copy === 'copied' ? 'Copied' : 'Copy code'}
        </button>
        <span className="visually-hidden" role="status">
          {copy === 'copied' ? 'Code copied' : ''}
        </span>
      </div>
      {copy === 'failed' && (
        <p className="code-note code-error" role="alert">
          Could not copy. Select the code and copy it by hand.
        </p>
      )}
      <pre ref={scroller} className="code-body" data-testid="code">
        {lines.map((tokens, i) => {
          const owners = sketch.lineOwners[i] ?? [];
          const highlight = selected !== null && owners.includes(selected);
          const owner = highlight ? selected : owners[0];
          return (
            <span
              key={i}
              className="code-line"
              data-owners={owners.join(' ') || undefined}
              data-component={owner ? componentOf.get(owner) : undefined}
              data-highlight={highlight}
              onClick={() => onLineClick(owners)}
            >
              {tokens.map((token, j) =>
                token.kind === 'plain' ? (
                  token.text
                ) : (
                  <span key={j} className={`tok-${token.kind}`} data-component={token.component}>
                    {token.text}
                  </span>
                ),
              )}
              {'\n'}
            </span>
          );
        })}
      </pre>
    </section>
  );
}
