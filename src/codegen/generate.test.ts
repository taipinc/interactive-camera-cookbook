import { registry } from '../blocks/registry.ts';
import { removeBlock } from '../graph/graph.ts';
import type { BlockInstance, Graph } from '../graph/types.ts';
import basic from '../recipes/basic.json';
import specText from '../../SPEC.md?raw';
import { readP5Globals } from '../../scripts/p5-globals.mjs';
import { generateSketch } from './generate.ts';
import { P5_GLOBALS } from './p5Globals.ts';
import { toIdentifier } from './names.ts';

const basicGraph = () => structuredClone(basic) as Graph;

/** Basic recipe with Invert added after Pixelate. */
function withInvert(settings: Record<string, unknown>, params?: Record<string, number>): Graph {
  const graph = basicGraph();
  graph.blocks.splice(-1, 0, { id: 'invert1', type: 'invert', label: 'invert1', settings, params });
  graph.cables = graph.cables.filter((c) => c.to.block !== 'results');
  graph.cables.push(
    { from: { block: 'pixelate1', port: 'image' }, to: { block: 'invert1', port: 'image' } },
    { from: { block: 'invert1', port: 'image' }, to: { block: 'results', port: 'image' } },
  );
  return graph;
}

function setBlock(graph: Graph, id: string, change: Partial<BlockInstance>): Graph {
  graph.blocks = graph.blocks.map((b) => (b.id === id ? { ...b, ...change } : b));
  return graph;
}

describe('generateSketch', () => {
  it('writes exactly the example sketch from SPEC.md for the Basic recipe', () => {
    const example = /```javascript\n([\s\S]*?)```/.exec(specText)?.[1];
    expect(example).toBeDefined();
    expect(generateSketch(basicGraph(), registry).code).toBe(example);
  });

  it('is valid JavaScript for every variation tested here', () => {
    const graphs = [
      basicGraph(),
      withInvert({ runOn: 'pixels' }),
      withInvert({ runOn: 'shader' }),
      removeBlock(basicGraph(), 'webcam1'),
      removeBlock(basicGraph(), 'mouse1'),
    ];
    for (const graph of graphs) {
      expect(() => new Function(generateSketch(graph, registry).code)).not.toThrow();
    }
  });

  it('writes one pixelate function, called twice, for two Pixelate blocks', () => {
    const graph = basicGraph();
    graph.blocks.splice(-1, 0, {
      id: 'pixelate2',
      type: 'pixelate',
      label: 'pixelate2',
      params: { size: 4 },
    });
    graph.cables = graph.cables.filter((c) => c.to.block !== 'results');
    graph.cables.push(
      { from: { block: 'pixelate1', port: 'image' }, to: { block: 'pixelate2', port: 'image' } },
      { from: { block: 'pixelate2', port: 'image' }, to: { block: 'results', port: 'image' } },
    );
    const { code, lineOwners } = generateSketch(graph, registry);
    expect(code.match(/function pixelate\(/g)).toHaveLength(1);
    expect(code).toContain('pixelate(frame, floor(map(axis1, 0, 1, 1, 20)));');
    expect(code).toContain('// MODIFIER: pixelate2, block size 4\n  pixelate(frame, 4);');
    // The shared function's lines belong to both blocks.
    const lines = code.split('\n');
    const fnLine = lines.indexOf('function pixelate(img, size) {');
    expect(lineOwners[fnLine]).toEqual(['pixelate1', 'pixelate2']);
  });

  it('writes only the selected implementation', () => {
    const pixels = generateSketch(withInvert({ runOn: 'pixels' }, { amount: 0.7 }), registry).code;
    expect(pixels).toContain('// MODIFIER: invert1, amount 0.7\n  invert(frame, 0.7);');
    expect(pixels).toContain('function invert(img, amount) {');
    expect(pixels).not.toContain('invertFilter');
    expect(pixels).not.toContain('WEBGL');
    expect(pixels).not.toContain('gpu');

    const shader = generateSketch(withInvert({ runOn: 'shader' }, { amount: 0.7 }), registry).code;
    expect(shader).toContain('function invertFilter() {');
    expect(shader).not.toContain('function invert(');
    expect(shader).toContain('gpu = createGraphics(W, H, WEBGL);');
    expect(shader).toContain('invertShader = gpu.buildFilterShader(invertFilter);');
    expect(shader).toContain("invertShader.setUniform('amount', 0.7);");
  });

  it('moves the image to the GPU once for consecutive Shader steps', () => {
    const graph = withInvert({ runOn: 'shader' }, { amount: 0.5 });
    graph.blocks.splice(-1, 0, {
      id: 'invert2',
      type: 'invert',
      label: 'invert2',
      settings: { runOn: 'shader' },
    });
    graph.cables = graph.cables.filter((c) => c.to.block !== 'results');
    graph.cables.push(
      { from: { block: 'invert1', port: 'image' }, to: { block: 'invert2', port: 'image' } },
      { from: { block: 'invert2', port: 'image' }, to: { block: 'results', port: 'image' } },
    );
    const { code } = generateSketch(graph, registry);
    expect(code.match(/gpu\.image\(gpuFrame/g)).toHaveLength(1);
    expect(code.match(/frame = gpu\.get\(\);/g)).toHaveLength(1);
    expect(code).toContain(
      [
        "  invertShader.setUniform('amount', 0.5);",
        '  gpu.filter(invertShader);',
        '',
        '  // MODIFIER: invert2 on the graphics card, amount 1',
        "  invertShader.setUniform('amount', 1);",
        '  gpu.filter(invertShader);',
        '  frame = gpu.get();',
      ].join('\n'),
    );
    expect(() => new Function(code)).not.toThrow();
  });

  it('writes the Webcam mirrored unless mirror is off', () => {
    const graph = setBlock(basicGraph(), 'webcam1', { settings: { mirror: false } });
    const { code } = generateSketch(graph, registry);
    expect(code).toContain(
      "  // FEED: webcam1, the computer's camera\n  webcam1 = createCapture(VIDEO);",
    );
  });

  it('defaults to Pixels when runOn is not set', () => {
    const code = generateSketch(withInvert({}), registry).code;
    expect(code).toContain('invert(frame, 1);');
  });

  it('leaves out blocks that do not reach Results, and unused input values', () => {
    const graph = withInvert({ runOn: 'pixels' });
    graph.blocks.push(
      { id: 'mouse2', type: 'mouse', label: 'mouse2' },
      { id: 'axis9', type: 'axis', label: 'axis9' },
      { id: 'invert2', type: 'invert', label: 'invert2' },
    );
    graph.cables.push(
      { from: { block: 'mouse2', port: 'y' }, to: { block: 'axis9', port: 'in' } },
      { from: { block: 'axis9', port: 'out' }, to: { block: 'invert2', port: 'amount' } },
    );
    const { code, names } = generateSketch(graph, registry);
    expect(code).not.toMatch(/mouse2|axis9|invert2|mouseY/);
    expect(names).not.toHaveProperty('invert2');
  });

  it('draws a black canvas when no Feed reaches Results', () => {
    const { code } = generateSketch(removeBlock(basicGraph(), 'webcam1'), registry);
    expect(code).toContain('background(0);');
    expect(code).not.toContain('let frame');
    expect(code).not.toContain('pixelate');
    expect(code).not.toContain('mouse1');
  });

  it('writes Axis settings: flipped, edited range, not connected', () => {
    let graph = setBlock(basicGraph(), 'axis1', { settings: { invert: true } });
    expect(generateSketch(graph, registry).code).toContain(
      '// AXIS: axis1, mouse1 x turned into a number from 0 to 1, flipped\n' +
        '  let axis1 = 1 - constrain(map(mouse1X, 0, width, 0, 1), 0, 1);',
    );
    graph = setBlock(basicGraph(), 'axis1', { settings: { range: { min: 100, max: 300 } } });
    expect(generateSketch(graph, registry).code).toContain(
      'let axis1 = constrain(map(mouse1X, 100, 300, 0, 1), 0, 1);',
    );
    graph = removeBlock(basicGraph(), 'mouse1');
    expect(generateSketch(graph, registry).code).toContain('let axis1 = 0;');
  });

  it('records which lines belong to which block', () => {
    const { code, lineOwners } = generateSketch(basicGraph(), registry);
    const lines = code.split('\n');
    expect(lineOwners).toHaveLength(lines.length - 1); // code ends with a newline
    const linesOf = (id: string) => lines.filter((_, i) => lineOwners[i]?.includes(id));
    expect(linesOf('webcam1')).toEqual([
      'let webcam1;',
      "  // FEED: webcam1, the computer's camera, mirrored like a selfie",
      '  webcam1 = createCapture(VIDEO, { flipped: true });',
      '  webcam1.size(W, H);',
      '  webcam1.hide();',
      "  // FEED: take this frame's picture from the camera",
      '  frame = webcam1.get();',
    ]);
    expect(linesOf('mouse1')).toEqual([
      '  // INPUT: mouse1, the mouse position',
      '  let mouse1X = mouseX;',
    ]);
    expect(linesOf('pixelate1')[0]).toBe(
      '  // MODIFIER: pixelate1, block size from 1 to 20, controlled by axis1',
    );
    expect(linesOf('pixelate1')).toContain('function pixelate(img, size) {');
    expect(linesOf('results')).toEqual([
      '  // RESULTS: draw the frame to fill the canvas',
      '  image(frame, 0, 0, width, height);',
    ]);
    expect(lineOwners[0]).toEqual([]); // the header belongs to no block
  });

  it('starts every block with a one-line comment', () => {
    const { code, lineOwners } = generateSketch(withInvert({ runOn: 'shader' }), registry);
    const lines = code.split('\n');
    for (const id of ['mouse1', 'axis1', 'pixelate1', 'invert1', 'results']) {
      const first = lines.findIndex(
        (_, i) => lineOwners[i]?.includes(id) && lines[i]?.startsWith('  '),
      );
      expect(lines[first]?.trim()).toMatch(/^\/\/ [A-Z]+: /);
    }
  });
});

describe('block names', () => {
  it('turns labels into safe, unique names', () => {
    const graph = basicGraph();
    setBlock(graph, 'webcam1', { label: 'image' });
    setBlock(graph, 'mouse1', { label: '3 mice!' });
    setBlock(graph, 'axis1', { label: 'frame' });
    setBlock(graph, 'pixelate1', { label: 'pixelate' });
    const { code, names } = generateSketch(graph, registry);
    expect(names).toMatchObject({
      webcam1: 'image1',
      mouse1: 'block3mice',
      axis1: 'frame1',
      pixelate1: 'pixelate1',
    });
    expect(code).toContain('image1 = createCapture(VIDEO, { flipped: true });');
    expect(code).toContain('let block3miceX = mouseX;');
    expect(() => new Function(code)).not.toThrow();
  });

  it('keeps two labels that clean up the same apart', () => {
    const graph = withInvert({ runOn: 'pixels' });
    setBlock(graph, 'pixelate1', { label: 'my fx' });
    setBlock(graph, 'invert1', { label: 'my-fx' });
    expect(generateSketch(graph, registry).names).toMatchObject({
      pixelate1: 'myfx',
      invert1: 'myfx1',
    });
  });

  it('cleans labels into identifiers', () => {
    expect(toIdentifier('webcam1')).toBe('webcam1');
    expect(toIdentifier('')).toBe('block');
    expect(toIdentifier('ünï cam')).toBe('ncam');
  });

  it('knows every p5 global name (regenerate src/codegen/p5Globals.ts after a p5 upgrade)', () => {
    expect([...P5_GLOBALS]).toEqual(readP5Globals());
  });
});
