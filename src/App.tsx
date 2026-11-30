import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { setMediaFile } from './blocks/feeds/media.ts';
import { registry } from './blocks/registry.ts';
import { generateSketch } from './codegen/generate.ts';
import { Engine } from './engine/engine.ts';
import p5 from './engine/p5.ts';
import { loadGraph } from './graph/graph.ts';
import type { Graph } from './graph/types.ts';
import { RECIPES, type Recipe } from './recipes/index.ts';
import { CableLayer } from './ui/CableLayer.tsx';
import { codeFromPath } from './save/codes.ts';
import { openSave } from './save/client.ts';
import { CodePanel } from './ui/CodePanel.tsx';
import { SaveDialog } from './ui/SaveDialog.tsx';
import { Column } from './ui/Column.tsx';
import { RecipesMenu } from './ui/RecipesMenu.tsx';
import { chainFeed, createReducer, type BoardState } from './ui/model.ts';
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

function loadRecipe(recipe: Recipe) {
  const loaded = loadGraph(structuredClone(recipe.graph), registry);
  if (!loaded.ok) throw new Error(`Recipe ${recipe.name} is invalid: ${loaded.reason}`);
  return loaded.value;
}

/** A phone: a touch screen, narrow. Editing is designed for laptops; phones get Play view. */
function isPhone(): boolean {
  return Boolean(window.matchMedia?.('(pointer: coarse) and (max-width: 700px)').matches);
}

/**
 * On a phone, webcams that haven't chosen a camera use the back one (not mirrored): a phone is
 * mostly pointed at the world. The choice is written into the graph, so the code shows it too.
 */
function phoneDefaults(graph: Graph): Graph {
  if (!isPhone()) return graph;
  return {
    ...graph,
    blocks: graph.blocks.map((b) =>
      b.type === 'webcam' && b.settings?.camera === undefined
        ? { ...b, settings: { ...b.settings, camera: 'back', mirror: false } }
        : b,
    ),
  };
}

function initialState(): BoardState {
  return { graph: phoneDefaults(loadRecipe(RECIPES[0] as Recipe)), selected: null };
}

/** Play view opens by itself with `?play` in the address, and on phones. */
function initialPlay(): boolean {
  return new URLSearchParams(window.location.search).has('play') || isPhone();
}

export function App() {
  const [state, dispatch] = useReducer(reduce, undefined, initialState);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [animate, setAnimate] = useState(initialAnimate);
  const [play, setPlay] = useState(initialPlay);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(() => {
    const code = codeFromPath(window.location.pathname);
    return code ? { text: `Opening save ${code}…`, error: false } : null;
  });

  // A save link (/s/k7f2q9m) opens that save: in the editor on a laptop, in Play on a phone.
  useEffect(() => {
    const code = codeFromPath(window.location.pathname);
    if (!code) return;
    let live = true;
    openSave(code)
      .then((json) => {
        if (!live) return;
        const loaded = loadGraph(json, registry); // checks it, and upgrades older saves
        if (!loaded.ok) throw new Error(`Save ${code} can't be opened: ${loaded.reason}`);
        dispatch({ type: 'load', graph: phoneDefaults(loaded.value) });
        const files = loaded.value.blocks.some(
          (b) => b.type === 'imageFile' || b.type === 'videoFile',
        );
        setNotice(
          files
            ? { text: 'This save uses pictures or videos: choose the files again.', error: false }
            : null,
        );
      })
      .catch((error: Error) => live && setNotice({ text: error.message, error: true }));
    return () => {
      live = false;
    };
  }, []);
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
        recipes: RECIPES,
        getGraph: () => graphRef.current,
      },
    });
  }, [engine]);

  // Play view: the picture fills the screen. On a laptop it also asks for real full screen;
  // leaving full screen (Esc) leaves Play view too.
  const inFullscreen = useRef(false); // true once our full screen request has gone through
  const enterPlay = () => {
    setPlay(true);
    document.documentElement
      .requestFullscreen?.()
      .then(() => (inFullscreen.current = true))
      .catch(() => {});
  };
  const exitPlay = useCallback(() => {
    setPlay(false);
    inFullscreen.current = false;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }, []);
  useEffect(() => {
    if (!play) return;
    document.body.classList.add('playing');
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') exitPlay();
    };
    // Esc in full screen is taken by the browser to leave full screen: follow it out.
    const onFullscreen = () => {
      if (inFullscreen.current && !document.fullscreenElement) exitPlay();
    };
    const timer = window.setInterval(onFullscreen, 250); // Safari's events can be late or prefixed
    window.addEventListener('keydown', onKey);
    document.addEventListener('fullscreenchange', onFullscreen);
    document.addEventListener('webkitfullscreenchange', onFullscreen);
    return () => {
      document.body.classList.remove('playing');
      window.clearInterval(timer);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('fullscreenchange', onFullscreen);
      document.removeEventListener('webkitfullscreenchange', onFullscreen);
    };
  }, [play, exitPlay]);

  // The camera switch in Play view: front (mirrored) or back (not mirrored).
  const feedId = chainFeed(graph, registry);
  const feed = feedId ? graph.blocks.find((b) => b.id === feedId) : undefined;
  const flipCamera =
    feed?.type === 'webcam'
      ? () => {
          const back = feed.settings?.camera !== 'back';
          dispatch({
            type: 'setSetting',
            id: feed.id,
            key: 'camera',
            value: back ? 'back' : 'front',
          });
          dispatch({ type: 'setSetting', id: feed.id, key: 'mirror', value: !back });
        }
      : null;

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
    <div className="app" data-play={play || undefined}>
      {!play && (
        <header className="topbar">
          <h1 className="app-title">Interactive Camera Cookbook</h1>
          <div className="topbar-actions">
            <RecipesMenu
              recipes={RECIPES}
              onLoad={(recipe) =>
                dispatch({ type: 'load', graph: phoneDefaults(loadRecipe(recipe)) })
              }
            />
            <button type="button" aria-pressed={animate} onClick={toggleAnimate}>
              Cable motion
            </button>
            <button type="button" aria-pressed={showCode} onClick={() => setShowCode(!showCode)}>
              {showCode ? 'Hide code' : 'Show code'}
            </button>
            <button type="button" onClick={() => dispatch({ type: 'clear' })}>
              Clear board
            </button>
            <button type="button" onClick={() => setSaving(true)}>
              Save
            </button>
            <button type="button" className="play-button" onClick={enterPlay}>
              Play
            </button>
          </div>
        </header>
      )}
      {notice && (
        <div className={`notice${notice.error ? ' notice-error' : ''}`} role="status">
          <p>{notice.text}</p>
          <button type="button" aria-label="Dismiss" onClick={() => setNotice(null)}>
            ×
          </button>
        </div>
      )}
      {saving && <SaveDialog graph={graph} onClose={() => setSaving(false)} />}
      <main className="workspace">
        <div className="board" ref={board}>
          {!play && (
            <>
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
            </>
          )}
          <ResultsNode
            blockId={results?.id ?? null}
            graph={graph}
            registry={registry}
            selected={Boolean(results && selected === results.id)}
            onSelect={() => results && select(results.id)}
            onEngine={onEngine}
            play={play ? { onExit: exitPlay, onFlipCamera: flipCamera } : null}
          />
        </div>
        {!play && (
          <Properties
            graph={graph}
            registry={registry}
            selected={selected}
            engine={engine}
            dispatch={dispatch}
          />
        )}
      </main>
      {sketch && !play && (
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
