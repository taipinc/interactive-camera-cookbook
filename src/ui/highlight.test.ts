import { registry } from '../blocks/registry.ts';
import { generateSketch } from '../codegen/generate.ts';
import { loadGraph } from '../graph/graph.ts';
import basic from '../recipes/basic.json';
import { highlightLines, type Token } from './highlight.ts';

const join = (lines: Token[][]) => lines.map((l) => l.map((t) => t.text).join('')).join('\n');
const kinds = (line: Token[] | undefined) =>
  (line ?? []).filter((t) => t.kind !== 'plain').map((t) => `${t.kind}:${t.text}`);

describe('highlightLines', () => {
  it('gives back the code exactly', () => {
    const graph = loadGraph(structuredClone(basic), registry);
    if (!graph.ok) throw new Error(graph.reason);
    const { code } = generateSketch(graph.value, registry);
    expect(join(highlightLines(code))).toBe(code);
  });

  it('marks comments, keywords, numbers, strings, p5 names and block names', () => {
    const blocks = new Map([['axis1', 'axis' as const]]);
    const [line] = highlightLines('let axis1 = map(mouseX, 0, width, 0, 1.5); // the axis', blocks);
    expect(kinds(line)).toEqual([
      'keyword:let',
      'block:axis1',
      'builtin:map',
      'builtin:mouseX',
      'number:0',
      'builtin:width',
      'number:0',
      'number:1.5',
      'comment:// the axis',
    ]);
    expect(line?.find((t) => t.kind === 'block')?.component).toBe('axis');
    expect(kinds(highlightLines("let s = 'a // not a comment';")[0])).toEqual([
      'keyword:let',
      "string:'a // not a comment'",
    ]);
  });

  it('leaves properties plain, even when p5 has a global of that name', () => {
    expect(kinds(highlightLines('img.width + width')[0])).toEqual(['builtin:width']);
  });

  it('splits a block comment across its lines', () => {
    const lines = highlightLines('/* one\ntwo */ let x;');
    expect(lines).toHaveLength(2);
    expect(kinds(lines[0])).toEqual(['comment:/* one']);
    expect(kinds(lines[1])).toEqual(['comment:two */', 'keyword:let']);
  });
});
