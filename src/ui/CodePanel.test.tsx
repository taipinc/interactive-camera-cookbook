import { fireEvent, render, screen } from '@testing-library/react';
import { registry } from '../blocks/registry.ts';
import { generateSketch } from '../codegen/generate.ts';
import { loadGraph } from '../graph/graph.ts';
import type { Graph } from '../graph/types.ts';
import basic from '../recipes/basic.json';
import { CodePanel } from './CodePanel.tsx';

function basicGraph(): Graph {
  const loaded = loadGraph(structuredClone(basic), registry);
  if (!loaded.ok) throw new Error(loaded.reason);
  return loaded.value;
}

function setup(selected: string | null, graph = basicGraph()) {
  const sketch = generateSketch(graph, registry);
  const onSelect = vi.fn();
  render(
    <CodePanel
      sketch={sketch}
      graph={graph}
      registry={registry}
      selected={selected}
      onSelect={onSelect}
    />,
  );
  const lines = Array.from(screen.getByTestId('code').querySelectorAll('.code-line'));
  return { sketch, onSelect, lines };
}

describe('CodePanel', () => {
  it('shows one line per generated line, and the code as its text', () => {
    const { sketch, lines } = setup(null);
    expect(lines).toHaveLength(sketch.lineOwners.length);
    expect(screen.getByTestId('code').textContent).toBe(sketch.code);
  });

  it('highlights exactly the selected block’s lines', () => {
    for (const id of ['webcam1', 'mouse1', 'axis1', 'pixelate1', 'results']) {
      const { sketch, lines } = setup(id);
      const expected = sketch.lineOwners.flatMap((o, i) => (o.includes(id) ? [i] : []));
      const shown = lines.flatMap((l, i) =>
        l.getAttribute('data-highlight') === 'true' ? [i] : [],
      );
      expect(expected.length).toBeGreaterThan(0);
      expect(shown).toEqual(expected);
      document.body.innerHTML = '';
    }
  });

  it('selects a line’s block on click; shared header lines select nothing', () => {
    const { sketch, onSelect, lines } = setup(null);
    const axisLine = sketch.lineOwners.findIndex((o) => o.includes('axis1'));
    fireEvent.click(lines[axisLine] as Element);
    expect(onSelect).toHaveBeenCalledWith('axis1');
    onSelect.mockClear();
    fireEvent.click(lines[0] as Element); // "Made with the Interactive Camera Cookbook"
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('says so when the selected block adds no code', () => {
    const graph = basicGraph();
    graph.cables = graph.cables.filter((c) => c.from.block !== 'mouse1');
    setup('mouse1', graph);
    expect(screen.getByText(/mouse1 adds no code yet/)).toBeInTheDocument();
  });

  it('copies the full sketch', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { sketch } = setup(null);
    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(sketch.code);
  });
});
