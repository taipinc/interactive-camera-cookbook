import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { setMediaFile } from './blocks/feeds/media.ts';
import { registry } from './blocks/registry.ts';
import { generateSketch } from './codegen/generate.ts';
import { Engine } from './engine/engine.ts';
import p5 from './engine/p5.ts';
import { loadGraph } from './graph/graph.ts';
import type { Graph } from './graph/types.ts';
import basic from './recipes/basic.json';
import { CableLayer } from './ui/CableLayer.tsx';
import { CodePanel } from './ui/CodePanel.tsx';
import { Column } from './ui/Column.tsx';
import { createReducer, type BoardState } from './ui/model.ts';
import { Properties } from './ui/Properties.tsx';
import { ResultsNode } from './ui/ResultsNode.tsx';
import './ui/board.css';

const reduce = createReducer(registry);
const ANIMATE_KEY = 'cookbook.cableMotion';

/** Cable motion is on unless the viewer turned it off or prefers reduced motion. */
function initialAnimate(): boolean {
  try {
    const saved = localStorage.getItem(ANIMATE_KEY);
    if (saved !== null) return saved === 'true';
  } catch {
    // Storage can be blocked: fall through to the default.
  }
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function initialState(): BoardState {
  const loaded = loadGraph(structuredClone(basic), registry);
  if (!loaded.ok) throw new Error(`Basic recipe is invalid: ${loaded.reason}`);
  return { graph: loaded.value, selected: null };
}

export function App() {
  const [state, dispatch] = useReducer(reduce, undefined, initialState);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [animate, setAnimate] = useState(initialAnimate);
  const board = useRef<HTMLDivElement>(null);
  const { graph, selected } = state;
  const results = graph.blocks.find((b) => registry[b.type]?.component === 'results');
  const sketch = useMemo(
    () => (showCode ? generateSketch(graph, registry) : null),
    [graph, showCode],
  );

  // Hook for browser tests: the engine pieces and the current graph.
  const graphRef = useRef<Graph>(graph);
  useEffect(() => {
    graphRef.current = graph;
  }, [graph]);
  useEffect(() => {
    Object.assign(window, {
      __cookbook: {
        engine,
        registry,
        Engine,
        p5,
        loadGraph,
        generateSketch,
        setMediaFile,
        getGraph: () => graphRef.current,
      },
    });
  }, [engine]);

  const onEngine = useCallback((created: Engine | null) => setEngine(created), []);
  const select = (id: string) => dispatch({ type: 'select', id });
  const add = (blockType: string) => dispatch({ type: 'add', blockType });
  const columnProps = { graph, registry, engine, selected, onSelect: select, onAdd: add };
  const toggleAnimate = () => {
    setAnimate(!animate);
    try {
      localStorage.setItem(ANIMATE_KEY, String(!animate));
    } catch {
      // Storage can be blocked; the choice then lasts until reload.
    }
  };

  return (
    <div className="app">
      <header className="topbar">
        <h1 className="app-title">Interactive Camera Cookbook</h1>
        <div className="topbar-actions">
          <button type="button" aria-pressed={animate} onClick={toggleAnimate}>
            Cable motion
          </button>
          <button type="button" aria-pressed={showCode} onClick={() => setShowCode(!showCode)}>
            {showCode ? 'Hide code' : 'Show code'}
          </button>
          <button type="button" onClick={() => dispatch({ type: 'clear' })}>
            Clear board
          </button>
        </div>
      </header>
      <main className="workspace">
        <div className="board" ref={board}>
          <CableLayer
            graph={graph}
            registry={registry}
            board={board}
            animate={animate}
            dispatch={dispatch}
          />
          <Column component="feed" title="Feed" {...columnProps} />
          <Column component="input" title="Input" {...columnProps} />
          <Column component="axis" title="Axis" {...columnProps} />
          <Column
            component="modifier"
            title="Modifiers"
            {...columnProps}
            onMove={(id, index) => dispatch({ type: 'move', id, index })}
          />
          <ResultsNode
            blockId={results?.id ?? null}
            graph={graph}
            registry={registry}
            selected={Boolean(results && selected === results.id)}
            onSelect={() => results && select(results.id)}
            onEngine={onEngine}
          />
        </div>
        <Properties
          graph={graph}
          registry={registry}
          selected={selected}
          engine={engine}
          dispatch={dispatch}
        />
      </main>
      {sketch && (
        <CodePanel
          sketch={sketch}
          graph={graph}
          registry={registry}
          selected={selected}
          onSelect={select}
        />
      )}
    </div>
  );
}
