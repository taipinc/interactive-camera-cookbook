// Live views on a card: a thumbnail of a block's image, or a readout of its values.
// Both are drawn by the engine every frame, straight into the DOM, never through React state.
import { useEffect, useRef } from 'react';
import type { Engine } from '../engine/engine.ts';
import type { BlockDefinition } from '../blocks/types.ts';

/** The image a Feed or Modifier outputs, drawn by the engine (from the GPU for Shader steps). */
export function Thumbnail({ engine, blockId }: { engine: Engine | null; blockId: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!engine || !canvas.current) return;
    engine.setThumbnail(blockId, canvas.current);
    return () => engine.setThumbnail(blockId, null);
  }, [engine, blockId]);
  return (
    <canvas
      ref={canvas}
      className="thumb"
      width={160}
      height={120}
      data-testid={`thumb-${blockId}`}
      aria-hidden="true"
    />
  );
}

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/**
 * An Input's values: a dot moving in a small box when it has x and y (the mouse), else one bar
 * per value. An Axis's value: one bar from 0 to 1.
 */
export function Readout({
  engine,
  blockId,
  def,
}: {
  engine: Engine | null;
  blockId: string;
  def: BlockDefinition;
}) {
  const root = useRef<HTMLDivElement>(null);
  const isAxis = def.component === 'axis';
  const ports = def.outputs.map((p) => p.id);
  const asDot = !isAxis && ports.includes('x') && ports.includes('y');

  useEffect(() => {
    if (!engine) return;
    return engine.onFrame((result) => {
      const el = root.current;
      if (!el) return;
      if (isAxis) {
        const value = result.axisValues.get(blockId);
        el.style.setProperty('--v0', String(clamp01(value ?? 0)));
        el.dataset.value = value === undefined ? '' : value.toFixed(3);
        return;
      }
      const values = result.inputValues.get(blockId);
      const ranges = result.inputRanges.get(blockId);
      if (!values || !ranges) return;
      const norm = (port: string) => {
        const range = ranges[port];
        const v = values[port] ?? 0;
        return range ? clamp01((v - range.min) / (range.max - range.min || 1)) : 0;
      };
      if (asDot) {
        el.style.setProperty('--x', String(norm('x')));
        el.style.setProperty('--y', String(norm('y')));
        el.dataset.pressed = String((values.pressed ?? 0) > 0);
      } else {
        ports.forEach((port, i) => el.style.setProperty(`--v${i}`, String(norm(port))));
      }
    });
    // `ports` is derived from `def`, which is stable per block type.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, blockId, isAxis, asDot]);

  if (asDot) {
    return (
      <div
        ref={root}
        className="readout readout-dot"
        data-testid={`readout-${blockId}`}
        aria-hidden="true"
      >
        <span className="readout-point" />
      </div>
    );
  }
  const bars = isAxis ? ['value'] : ports;
  return (
    <div
      ref={root}
      className="readout readout-bars"
      data-testid={`readout-${blockId}`}
      aria-hidden="true"
    >
      {bars.map((port, i) => (
        <span key={port} className="readout-bar">
          <span className="readout-fill" style={{ transform: `scaleX(var(--v${i}, 0))` }} />
        </span>
      ))}
    </div>
  );
}
