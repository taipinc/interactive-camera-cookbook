// Temporary debug page (stage 1): loads a recipe from JSON and runs it. Edit the JSON to change
// the graph live. Replaced by the board in stage 3.
import '../styles/tokens.css';
import '../styles/global.css';
import './debug.css';
import { registry } from '../blocks/registry.ts';
import { generateSketch } from '../codegen/generate.ts';
import { Engine } from '../engine/engine.ts';
import p5 from '../engine/p5.ts';
import { loadGraph } from '../graph/graph.ts';
import type { Graph } from '../graph/types.ts';
import basic from '../recipes/basic.json';
import basicInvert from './basic-invert.json';

const recipes: Record<string, unknown> = { basic, 'basic-invert': basicInvert };

const canvasEl = document.getElementById('canvas') as HTMLElement;
const statsEl = document.getElementById('stats') as HTMLElement;
const statusEl = document.getElementById('status') as HTMLElement;
const jsonEl = document.getElementById('json') as HTMLTextAreaElement;
const codeEl = document.getElementById('code') as HTMLElement;

function showStatus(message: string, isError: boolean): void {
  statusEl.textContent = message;
  statusEl.classList.toggle('error', isError);
}

function parse(text: string): Graph | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    showStatus(`JSON: ${(err as Error).message}`, true);
    return null;
  }
  const loaded = loadGraph(json, registry);
  if (!loaded.ok) {
    showStatus(loaded.reason, true);
    return null;
  }
  showStatus('Graph applied', false);
  codeEl.textContent = generateSketch(loaded.value, registry).code;
  return loaded.value;
}

jsonEl.value = JSON.stringify(basic, null, 2);
const initial = parse(jsonEl.value) as Graph;
const engine = new Engine(canvasEl, initial, registry, { canvasWidth: 640, canvasHeight: 480 });

let timer = 0;
jsonEl.addEventListener('input', () => {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    const graph = parse(jsonEl.value);
    if (graph) engine.setGraph(graph);
  }, 250);
});

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-recipe]')) {
  button.addEventListener('click', () => {
    jsonEl.value = JSON.stringify(recipes[button.dataset.recipe ?? ''], null, 2);
    const graph = parse(jsonEl.value);
    if (graph) engine.setGraph(graph);
  });
}

window.setInterval(() => {
  const { fps, setupCounts } = engine.stats();
  const camera = Object.entries(setupCounts)
    .filter(([id]) => id.startsWith('webcam'))
    .map(([id, count]) => `${id} started ${count}×`)
    .join(', ');
  statsEl.textContent = `${fps.toFixed(1)} fps · ${camera || 'no camera'}`;
}, 500);

// For browser tests.
Object.assign(window, { __cookbook: { engine, registry, Engine, p5, loadGraph, generateSketch } });
