import { useEffect, useRef, useState } from 'react';
import type { Registry } from '../blocks/types.ts';
import { Engine } from '../engine/engine.ts';
import type { Graph } from '../graph/types.ts';

interface Props {
  graph: Graph;
  registry: Registry;
  selected: boolean;
  onSelect(): void;
  onEngine(engine: Engine | null): void;
}

/** The Results node: the large live preview. The engine draws into it directly. */
export function ResultsNode({ graph, registry, selected, onSelect, onEngine }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const latestGraph = useRef(graph);
  const [fps, setFps] = useState(0);

  useEffect(() => {
    if (!host.current) return;
    const created = new Engine(host.current, latestGraph.current, registry, {
      canvasWidth: 640,
      canvasHeight: 480,
    });
    engine.current = created;
    onEngine(created);
    const timer = window.setInterval(() => setFps(created.stats().fps), 1000);
    return () => {
      window.clearInterval(timer);
      created.destroy();
      engine.current = null;
      onEngine(null);
    };
  }, [registry, onEngine]);

  useEffect(() => {
    latestGraph.current = graph;
    engine.current?.setGraph(graph);
  }, [graph]);

  return (
    <section className="results" aria-label="Results">
      <button type="button" className="results-title" aria-pressed={selected} onClick={onSelect}>
        Results
      </button>
      <div className="preview" ref={host} data-testid="preview" />
      <p className="results-fps" data-testid="fps">
        {fps > 0 ? `${Math.round(fps)} frames per second` : 'Starting…'}
      </p>
    </section>
  );
}
