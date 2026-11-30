// The visual example next to each block type in the add menu (SPEC: "Add menu"). Modifiers show
// their effect on the sample picture, using the very pixel function the sketch will contain;
// hovering one sweeps its first parameter, so you see what that parameter does. Feeds show the
// sample picture; Inputs and Axes show a small looping drawing of the value they give.
import { useEffect, useRef, type ReactNode } from 'react';
import { allImplementations, type BlockDefinition } from '../blocks/types.ts';
import { compileFunction, plainHelpers } from '../engine/compile.ts';
import { sampleImageData, SAMPLE_HEIGHT, SAMPLE_WIDTH } from '../engine/sample.ts';

const compiled = new Map<string, (...args: unknown[]) => void>();

/** Runs a Modifier's pixel function (its first kind) on the sample, with these parameters. */
function renderModifier(def: BlockDefinition, values: number[] | null, target: ImageData) {
  const source = sampleImageData();
  if (def.component !== 'modifier' || !source) return;
  const set = allImplementations(def)[0];
  const impl = set?.implementations.pixels;
  if (!set || !impl) return;
  let fn = compiled.get(impl.functionName);
  if (!fn) {
    fn = compileFunction(impl.source, impl.functionName, plainHelpers) as (
      ...args: unknown[]
    ) => void;
    compiled.set(impl.functionName, fn);
  }
  target.data.set(source.data);
  const img = {
    width: target.width,
    height: target.height,
    pixels: target.data,
    loadPixels() {},
    updatePixels() {},
  };
  const args = values ?? set.params.map((p) => p.default);
  fn(img, ...args);
}

function ModifierExample({ def }: { def: BlockDefinition }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx || def.component !== 'modifier') return;
    const image = ctx.createImageData(SAMPLE_WIDTH, SAMPLE_HEIGHT);
    const still = () => {
      renderModifier(def, null, image);
      ctx.putImageData(image, 0, 0);
    };
    still();

    // Hovering (or focusing) the menu entry sweeps the first parameter up and down.
    const item = el.closest('button');
    const params = allImplementations(def)[0]?.params ?? [];
    const first = params[0];
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!item || !first || reduce) return;
    let frame = 0;
    let start = 0;
    const tick = (now: number) => {
      start ||= now;
      const t = 0.5 - 0.5 * Math.cos(((now - start) / 2400) * Math.PI * 2);
      let v = first.min + t * (first.max - first.min);
      if (first.integer) v = Math.floor(v);
      renderModifier(
        def,
        params.map((p, i) => (i === 0 ? v : p.default)),
        image,
      );
      ctx.putImageData(image, 0, 0);
      frame = requestAnimationFrame(tick);
    };
    const play = () => {
      cancelAnimationFrame(frame);
      start = 0;
      frame = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      still();
    };
    item.addEventListener('pointerenter', play);
    item.addEventListener('focus', play);
    item.addEventListener('pointerleave', stop);
    item.addEventListener('blur', stop);
    return () => {
      cancelAnimationFrame(frame);
      item.removeEventListener('pointerenter', play);
      item.removeEventListener('focus', play);
      item.removeEventListener('pointerleave', stop);
      item.removeEventListener('blur', stop);
    };
  }, [def]);
  return (
    <canvas
      ref={canvas}
      className="example"
      width={SAMPLE_WIDTH}
      height={SAMPLE_HEIGHT}
      data-testid={`example-${def.type}`}
    />
  );
}

function SampleExample({ type }: { type: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    const source = sampleImageData();
    if (ctx && source) ctx.putImageData(source, 0, 0);
  }, []);
  return (
    <span className={`example example-feed example-${type}`}>
      <canvas ref={canvas} width={SAMPLE_WIDTH} height={SAMPLE_HEIGHT} />
    </span>
  );
}

/** Small looping drawings of the values Inputs and Axes give. */
function ValueExample({ type }: { type: string }) {
  let drawing: ReactNode;
  switch (type) {
    case 'mouse':
      drawing = (
        <>
          <rect x="6" y="6" width="68" height="48" rx="6" className="ex-frame" />
          <circle r="5" className="ex-dot ex-wander" />
        </>
      );
      break;
    case 'keyboard':
      drawing = (
        <>
          <rect x="28" y="10" width="24" height="20" rx="4" className="ex-key ex-blink" />
          <rect x="28" y="34" width="24" height="16" rx="4" className="ex-key" />
          <rect x="2" y="34" width="24" height="16" rx="4" className="ex-key" />
          <rect x="54" y="34" width="24" height="16" rx="4" className="ex-key ex-blink-late" />
        </>
      );
      break;
    case 'oscillator':
      drawing = (
        <>
          <path d="M4 30 C 14 4, 24 4, 34 30 S 54 56, 64 30 S 74 8, 78 14" className="ex-line" />
          <circle r="4" className="ex-dot ex-ride" />
        </>
      );
      break;
    case 'slider':
      drawing = (
        <>
          <rect x="8" y="28" width="64" height="4" rx="2" className="ex-frame" />
          <circle cy="30" r="7" className="ex-dot ex-slide" />
        </>
      );
      break;
    case 'button':
      drawing = <rect x="18" y="18" width="44" height="24" rx="12" className="ex-key ex-press" />;
      break;
    default: // axis: a bar from 0 to 1
      drawing = (
        <>
          <rect x="6" y="24" width="68" height="12" rx="6" className="ex-frame" />
          <rect x="6" y="24" width="68" height="12" rx="6" className="ex-fill ex-grow" />
        </>
      );
  }
  return (
    <svg className={`example example-value example-${type}`} viewBox="0 0 80 60" aria-hidden>
      {drawing}
    </svg>
  );
}

export function Example({ def }: { def: BlockDefinition }) {
  if (def.component === 'modifier') return <ModifierExample def={def} />;
  if (def.component === 'feed') return <SampleExample type={def.type} />;
  return <ValueExample type={def.type} />;
}
