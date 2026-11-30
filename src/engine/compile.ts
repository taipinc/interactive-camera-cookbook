// Turns the source text of a pixel function into a callable function. The same text is copied
// into the generated sketch, so the preview runs exactly the code students will read.

/** p5 helpers a pixel function may use. Keep in sync with the ESLint globals for src/pixels. */
export const PIXEL_HELPERS = [
  'floor',
  'round',
  'ceil',
  'abs',
  'min',
  'max',
  'constrain',
  'map',
  'lerp',
  'sqrt',
  'pow',
  'dist',
  'exp',
  'sin',
  'cos',
  'radians',
] as const;

const DEG_TO_RAD = Math.PI / 180; // p5's constant

export type PixelHelpers = Record<(typeof PIXEL_HELPERS)[number], (...args: number[]) => number>;

// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
export type CompiledFunction = Function;

/**
 * Compiles a source file that declares `function <functionName>(...)`. The p5 helpers are passed
 * in by name, so `floor(...)` in the source calls the p5 instance's `floor`.
 */
export function compileFunction(
  source: string,
  functionName: string,
  helpers: PixelHelpers,
): CompiledFunction {
  if (!new RegExp(`function\\s+${functionName}\\s*\\(`).test(source)) {
    throw new Error(`Source does not declare function ${functionName}`);
  }
  const names = PIXEL_HELPERS as readonly string[];
  const factory = new Function(...names, `${source}\nreturn ${functionName};`);
  return factory(...names.map((name) => helpers[name as keyof PixelHelpers])) as CompiledFunction;
}

/**
 * The p5 helpers, as exact copies of p5 2.4.0's own formulas (same operations in the same order,
 * so the same results to the last bit). The engine uses these rather than the p5 instance's
 * methods: the module build wraps every p5 method in an argument check, which made pixel loops
 * several times slower than in the student's sketch (p5.min.js has no such wrapper). The
 * consistency test runs the real p5.min.js against them. Sketches never change angleMode, so
 * sin and cos take radians.
 */
export const plainHelpers: PixelHelpers = {
  floor: Math.floor,
  round: (n) => Math.round(n),
  ceil: Math.ceil,
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  constrain: (n, low, high) => Math.max(Math.min(n, high), low),
  map: (n, start1, stop1, start2, stop2) =>
    ((n - start1) / (stop1 - start1)) * (stop2 - start2) + start2,
  lerp: (start, stop, amt) => amt * (stop - start) + start,
  sqrt: Math.sqrt,
  pow: Math.pow,
  dist: (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1),
  exp: Math.exp,
  sin: Math.sin,
  cos: Math.cos,
  radians: (angle) => angle * DEG_TO_RAD,
};
