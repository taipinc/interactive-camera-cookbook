// Cables: an SVG layer behind the cards, drawn from the ports' real positions. Positions are
// re-measured every animation frame (cheap: a few rectangles) and paths are only rewritten when
// something moved, so cables stay attached through scrolling, resizing and card drags.
// Dragging from a port draws a loose cable; dropping it runs `dropCable` (ports.ts).
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Registry } from '../blocks/types.ts';
import { cableInto, findBlock } from '../graph/graph.ts';
import type { Cable, Graph, PortRef } from '../graph/types.ts';
import type { Action } from './model.ts';
import { cablePath, dropCable, type Point, type PortEnd, type Side } from './ports.ts';

interface Props {
  graph: Graph;
  registry: Registry;
  board: RefObject<HTMLElement | null>;
  animate: boolean;
  dispatch(action: Action): void;
}

interface Hint {
  text: string;
  x: number;
  y: number;
}

const cableKey = (c: Cable) => `${c.from.block}:${c.from.port}>${c.to.block}:${c.to.port}`;

function portElement(board: HTMLElement, end: PortEnd): HTMLElement | null {
  return board.querySelector(
    `.port[data-port="${CSS.escape(`${end.block}:${end.port}`)}"][data-direction="${end.direction}"]`,
  );
}

function portEndOf(el: Element | null): PortEnd | null {
  const port = el?.closest<HTMLElement>('.port');
  const [block, name] = (port?.dataset.port ?? '').split(':');
  const direction = port?.dataset.direction;
  if (!block || !name || (direction !== 'in' && direction !== 'out')) return null;
  return { block, port: name, direction };
}

export function CableLayer({ graph, registry, board, animate, dispatch }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const loose = useRef<SVGPathElement>(null);
  const graphRef = useRef(graph);
  const [hint, setHint] = useState<Hint | null>(null);
  const [drag, setDrag] = useState<{ kind: string; lifted: string | null } | null>(null);
  const dragRef = useRef<{ start: PortEnd; picked: PortRef | null; x: number; y: number } | null>(
    null,
  );

  useEffect(() => {
    graphRef.current = graph;
  }, [graph]);

  // Measure ports and redraw cables whenever anything moved.
  useEffect(() => {
    let frame = 0;
    let last = '';
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const root = board.current;
      const layer = svg.current;
      if (!root || !layer) return;
      const origin = root.getBoundingClientRect();
      const point = (end: PortEnd): Point | null => {
        const el = portElement(root, end);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {
          x: r.left + r.width / 2 - origin.left + root.scrollLeft,
          y: r.top + r.height / 2 - origin.top + root.scrollTop,
          side: (el.dataset.side as Side) ?? null,
        };
      };
      const paths = layer.querySelectorAll<SVGPathElement>('path[data-cable]');
      const parts: string[] = [`${root.scrollWidth}x${root.scrollHeight}`];
      const ds: string[] = [];
      for (const path of paths) {
        const [from, to] = (path.dataset.cable ?? '').split('>');
        const [fb, fp] = (from ?? '').split(':');
        const [tb, tp] = (to ?? '').split(':');
        const a = fb && fp ? point({ block: fb, port: fp, direction: 'out' }) : null;
        const b = tb && tp ? point({ block: tb, port: tp, direction: 'in' }) : null;
        const d = a && b ? cablePath(a, b) : '';
        ds.push(d);
        parts.push(d);
      }
      const current = dragRef.current;
      if (current) {
        const a = point(current.start);
        const d = a ? cablePath(a, { x: current.x, y: current.y, side: null }) : '';
        loose.current?.setAttribute('d', d);
        parts.push(d);
      }
      const key = parts.join('|');
      if (key === last) return;
      last = key;
      layer.setAttribute('width', String(root.scrollWidth));
      layer.setAttribute('height', String(root.scrollHeight));
      paths.forEach((path, i) => path.setAttribute('d', ds[i] ?? ''));
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [board]);

  // Dragging from a port.
  useEffect(() => {
    const root = board.current;
    if (!root) return;
    let hintTimer = 0;

    const local = (e: PointerEvent) => {
      const origin = root.getBoundingClientRect();
      return {
        x: e.clientX - origin.left + root.scrollLeft,
        y: e.clientY - origin.top + root.scrollTop,
      };
    };
    const showHint = (text: string, e: PointerEvent, linger: boolean) => {
      window.clearTimeout(hintTimer);
      const { x, y } = local(e);
      setHint((h) => (h && h.text === text && !linger ? h : { text, x, y }));
      if (linger) hintTimer = window.setTimeout(() => setHint(null), 2500);
    };

    const down = (e: PointerEvent) => {
      const end = portEndOf(e.target as Element);
      if (!end || e.button !== 0) return;
      e.preventDefault();
      const kind = (e.target as Element).closest<HTMLElement>('.port')?.dataset.kind ?? 'value';
      // Pressing a connected value input lifts its cable off, to move it or drop it nowhere.
      const existing =
        end.direction === 'in' && kind === 'value' ? cableInto(graphRef.current, end) : undefined;
      const start: PortEnd = existing ? { ...existing.from, direction: 'out' } : end;
      const picked = existing ? { block: end.block, port: end.port } : null;
      dragRef.current = { start, picked, ...local(e) };
      setDrag({ kind, lifted: existing ? cableKey(existing) : null });
      root.dataset.dragging = 'true';
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
    };

    const targetOf = (e: PointerEvent) =>
      portEndOf(document.elementFromPoint(e.clientX, e.clientY));

    const mark = (target: PortEnd | null, ok: boolean | null) => {
      root.querySelectorAll('.port[data-drop]').forEach((el) => el.removeAttribute('data-drop'));
      const el = target && portElement(root, target);
      if (el && ok !== null) el.dataset.drop = ok ? 'ok' : 'refused';
    };

    const move = (e: PointerEvent) => {
      const current = dragRef.current;
      if (!current) return;
      Object.assign(current, local(e));
      const target = targetOf(e);
      if (!target) {
        mark(null, null);
        setHint(null);
        return;
      }
      const result = dropCable(graphRef.current, registry, current.start, target, current.picked);
      mark(target, result.ok);
      if (result.ok) setHint(null);
      else showHint(result.reason, e, false);
    };

    const finish = () => {
      dragRef.current = null;
      setDrag(null);
      mark(null, null);
      delete root.dataset.dragging;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };

    const up = (e: PointerEvent) => {
      const current = dragRef.current;
      if (!current) return finish();
      const target = targetOf(e);
      const result = dropCable(graphRef.current, registry, current.start, target, current.picked);
      finish();
      if (result.ok) {
        setHint(null);
        for (const action of result.actions) dispatch(action);
      } else if (result.reason) {
        showHint(result.reason, e, true); // keep it up for a moment after a refused drop
      }
    };
    const cancel = () => finish();

    root.addEventListener('pointerdown', down);
    return () => {
      root.removeEventListener('pointerdown', down);
      window.clearTimeout(hintTimer);
      finish();
    };
  }, [board, registry, dispatch]);

  const kindOf = (cable: Cable) => {
    const block = findBlock(graph, cable.from.block);
    const def = block && registry[block.type];
    return def?.outputs.find((p) => p.id === cable.from.port)?.cable ?? 'value';
  };

  return (
    <>
      <svg ref={svg} className="cables" aria-hidden="true" data-animate={animate}>
        <defs>
          {(['image', 'value'] as const).map((kind) => (
            <marker
              key={kind}
              id={`arrow-${kind}`}
              viewBox="0 0 6 6"
              refX="11"
              refY="3"
              markerWidth="6"
              markerHeight="6"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path d="M 0 0 L 6 3 L 0 6 z" className={`arrow arrow-${kind}`} />
            </marker>
          ))}
        </defs>
        {graph.cables.map((cable) => {
          const key = cableKey(cable);
          const kind = kindOf(cable);
          const lifted = drag?.lifted === key;
          return (
            <g key={key} className={`cable cable-${kind}`} data-lifted={lifted || undefined}>
              <path data-cable={key} className="cable-line" markerEnd={`url(#arrow-${kind})`} />
              {animate && <path data-cable={key} className="cable-stream" />}
            </g>
          );
        })}
      </svg>
      {/* The cable being dragged goes above the cards. */}
      <svg className="cables cables-top" aria-hidden="true">
        <path
          ref={loose}
          className={`cable-loose cable-${drag?.kind ?? 'value'}`}
          style={{ display: drag ? undefined : 'none' }}
        />
      </svg>
      {hint && (
        <p className="drag-hint" role="status" style={{ left: hint.x, top: hint.y }}>
          {hint.text}
        </p>
      )}
    </>
  );
}
