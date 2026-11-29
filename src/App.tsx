import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { registry } from './blocks/registry.ts';
import { generateSketch } from './codegen/generate.ts';
import { Engine } from './engine/engine.ts';
import p5 from './engine/p5.ts';
import { loadGraph } from './graph/graph.ts';
import type { Graph } from './graph/types.ts';
import basic from './recipes/basic.json';
import { Column } from './ui/Column.tsx';
import { createReducer, type BoardState } from './ui/model.ts';
import { Properties } from './ui/Properties.tsx';
import { ResultsNode } from './ui/ResultsNode.tsx';
import './ui/board.css';

const reduce = createReducer(registry);

function initialState(): BoardState {
  const loaded = loadGraph(structuredClone(basic), registry);
  if (!loaded.ok) throw new Error(`Basic recipe is invalid: ${loaded.reason}`);
  return { graph: loaded.value, selected: null };
}

export function App() {
  const [state, dispatch] = useReducer(reduce, undefined, initialState);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [showCode, setShowCode] = useState(false);
  const { graph, selected } = state;
  const results = graph.blocks.find((b) => registry[b.type]?.component === 'results');
  const code = useMemo(
    () => (showCode ? generateSketch(graph, registry).code : ''),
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
        getGraph: () => graphRef.current,
      },
    });
  }, [engine]);

  const onEngine = useCallback((created: Engine | null) => setEngine(created), []);
  const select = (id: string) => dispatch({ type: 'select', id });
  const add = (blockType: string) => dispatch({ type: 'add', blockType });
  const columnProps = { graph, registry, selected, onSelect: select, onAdd: add };

  return (
    <div className="app">
      <header className="topbar">
        <h1 className="app-title">Interactive Camera Cookbook</h1>
        <div className="topbar-actions">
          <button type="button" aria-pressed={showCode} onClick={() => setShowCode(!showCode)}>
            {showCode ? 'Hide code' : 'Show code'}
          </button>
          <button type="button" onClick={() => dispatch({ type: 'clear' })}>
            Clear board
          </button>
        </div>
      </header>
      <main className="workspace">
        <div className="board">
          <Column component="feed" title="Feed" {...columnProps} />
          <Column component="input" title="Input" {...columnProps} />
          <Column component="axis" title="Axis" {...columnProps} />
          <Column component="modifier" title="Modifiers" {...columnProps} />
          <ResultsNode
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
      {showCode && (
        <section className="code" aria-label="Generated code">
          <pre data-testid="code">{code}</pre>
        </section>
      )}
    </div>
  );
}
