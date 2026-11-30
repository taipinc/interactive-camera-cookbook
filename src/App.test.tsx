import { fireEvent, render, screen, within } from '@testing-library/react';
import { App } from './App.tsx';

// The p5 engine needs a real browser; browser tests cover it. Here it is a stub.
vi.mock('./engine/engine.ts', () => ({
  Engine: class {
    setGraph() {}
    destroy() {}
    stats() {
      return { fps: 0, frames: 0, frameMs: 0, setupCounts: {} };
    }
    lastFrame() {
      return null;
    }
    shaderAvailable() {
      return true;
    }
    setThumbnail() {}
    onFrame() {
      return () => {};
    }
  },
}));

describe('App', () => {
  it('opens with the Basic recipe on the board', () => {
    render(<App />);
    expect(
      screen.getByRole('heading', { name: 'Interactive Camera Cookbook' }),
    ).toBeInTheDocument();
    for (const [column, block] of [
      ['Feed', 'webcam1'],
      ['Input', 'mouse1'],
      ['Axis', 'axis1'],
      ['Modifiers', 'pixelate1'],
    ]) {
      const section = screen.getByRole('region', { name: column });
      expect(
        within(section).getByRole('button', { name: new RegExp(block as string) }),
      ).toBeInTheDocument();
    }
  });

  it('selects a block and shows its properties', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /pixelate1/ }));
    const panel = screen.getByRole('complementary', { name: 'Properties' });
    expect(within(panel).getByDisplayValue('pixelate1')).toBeInTheDocument();
    expect(within(panel).getByRole('group', { name: 'block size' })).toBeInTheDocument();
  });

  it('clears the board', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear board' }));
    expect(screen.queryByRole('button', { name: /webcam1/ })).not.toBeInTheDocument();
  });
});
