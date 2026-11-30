import { useEffect, useRef, useState } from 'react';
import type { Registry } from '../blocks/types.ts';
import { Engine } from '../engine/engine.ts';
import type { Graph } from '../graph/types.ts';
import { Port } from './Card.tsx';
import { portsOf } from './ports.ts';

interface Props {
  blockId: string | null;
  graph: Graph;
  registry: Registry;
  selected: boolean;
  onSelect(): void;
  onEngine(engine: Engine | null): void;
}

/** The Results node: the large live preview. The engine draws into it directly. */
export function ResultsNode({ blockId, graph, registry, selected, onSelect, onEngine }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const latestGraph = useRef(graph);
  const [stats, setStats] = useState({ fps: 0, frameMs: 0 });

  useEffect(() => {
    if (!host.current) return;
    const created = new Engine(host.current, latestGraph.current, registry, {
      canvasWidth: 640,
      canvasHeight: 480,
    });
    engine.current = created;
    onEngine(created);
    const timer = window.setInterval(() => {
      const { fps, frameMs } = created.stats();
      setStats({ fps, frameMs });
    }, 1000);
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

  const def = blockId
    ? registry[graph.blocks.find((b) => b.id === blockId)?.type ?? '']
    : undefined;
  return (
    <section className="results" aria-label="Results">
      {blockId &&
        def &&
        portsOf(def).map((port) => (
          <Port
            key={port.id}
            blockId={blockId}
            port={port}
            isConnected={graph.cables.some((c) => c.to.block === blockId)}
          />
        ))}
      <button type="button" className="results-title" aria-pressed={selected} onClick={onSelect}>
        Results
      </button>
      <div className="preview" ref={host} data-testid="preview" />
      <p className="results-fps" data-testid="fps">
        {stats.fps > 0
          ? `${Math.round(stats.fps)} frames per second · ${stats.frameMs.toFixed(1)} ms of work each`
          : 'Starting…'}
      </p>
    </section>
  );
}
