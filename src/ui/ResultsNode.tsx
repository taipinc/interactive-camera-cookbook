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
  /** Set in Play view: the picture fills the screen, with a way back and a camera switch. */
  play?: { onExit(): void; onFlipCamera: (() => void) | null } | null;
}

function feedCount(graph: Graph, registry: Registry): number {
  return graph.blocks.filter((b) => registry[b.type]?.component === 'feed').length;
}

/** The Results node: the large live preview. The engine draws into it directly. */
export function ResultsNode({
  blockId,
  graph,
  registry,
  selected,
  onSelect,
  onEngine,
  play = null,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const engine = useRef<Engine | null>(null);
  const latestGraph = useRef(graph);
  const [stats, setStats] = useState({ fps: 0, frameMs: 0 });
  const [problems, setProblems] = useState<[string, string][]>([]);

  useEffect(() => {
    if (!host.current) return;
    const created = new Engine(host.current, latestGraph.current, registry, {
      canvasWidth: 640,
      canvasHeight: 480,
    });
    engine.current = created;
    onEngine(created);
    // Feed messages (camera blocked, file can't be opened): React only hears when they change.
    let shown = '';
    const unsubscribe = created.onFrame((result) => {
      const list = [...result.problems];
      const key = JSON.stringify(list);
      if (key !== shown) {
        shown = key;
        setProblems(list);
      }
    });
    const timer = window.setInterval(() => {
      const { fps, frameMs } = created.stats();
      setStats({ fps, frameMs });
    }, 1000);
    return () => {
      unsubscribe();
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
    <section className="results" aria-label="Results" data-play={play ? true : undefined}>
      {play && (
        <div className="play-bar">
          <button type="button" onClick={play.onExit}>
            See the board
          </button>
          {play.onFlipCamera && (
            <button type="button" onClick={play.onFlipCamera}>
              Switch camera
            </button>
          )}
        </div>
      )}
      {!play &&
        blockId &&
        def &&
        portsOf(def).map((port) => (
          <Port
            key={port.id}
            blockId={blockId}
            port={port}
            isConnected={graph.cables.some((c) => c.to.block === blockId)}
          />
        ))}
      {!play && (
        <button type="button" className="results-title" aria-pressed={selected} onClick={onSelect}>
          Results
        </button>
      )}
      <div className="preview" ref={host} data-testid="preview" />
      <div className="results-problems" role="status">
        {problems.map(([id, text]) => (
          <p key={id} className="results-problem">
            {graph.blocks.length > 0 && feedCount(graph, registry) > 1
              ? `${graph.blocks.find((b) => b.id === id)?.label ?? id}: ${text}`
              : text}
          </p>
        ))}
      </div>
      <p className="results-fps" data-testid="fps" hidden={Boolean(play)}>
        {stats.fps > 0
          ? `${Math.round(stats.fps)} frames per second · ${stats.frameMs.toFixed(1)} ms of work each`
          : 'Starting…'}
      </p>
    </section>
  );
}
