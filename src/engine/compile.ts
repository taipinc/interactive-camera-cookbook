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
] as const;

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

/** Plain-JavaScript helpers with p5's behavior, for tests and anywhere without a p5 instance. */
export const plainHelpers: PixelHelpers = {
  floor: Math.floor,
  round: Math.round,
  ceil: Math.ceil,
  abs: Math.abs,
  min: Math.min,
  max: Math.max,
  constrain: (n, low, high) => Math.max(Math.min(n, high), low),
  map: (n, a, b, c, d) => ((n - a) / (b - a)) * (d - c) + c,
  lerp: (a, b, t) => a + (b - a) * t,
  sqrt: Math.sqrt,
  pow: Math.pow,
  dist: (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1),
};
