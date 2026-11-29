// Building a p5.strands filter from source text in p5 *instance mode*.
//
// Generated sketches run in global mode, where strands works as documented. The engine runs in
// instance mode, where p5 2.4.0 has two problems, both worked around here and only here:
//
// 1. Names like `uniformFloat`, `getTexture` and `mix` are only visible to the callback when the
//    instance's private `_runStrandsInGlobalMode` flag is set (what p5's own loadFilterShader
//    does). This only works on a WEBGL graphics: a 2D canvas builds filters on an internal
//    renderer with no link back to the instance.
// 2. With that flag, p5 copies every function on p5.prototype onto `window` with `.bind()`.
//    Hooks like `filterColor` are function objects with `.begin()`/`.end()`, and `.bind()` drops
//    those. We pass the real hook through strands' `scope` argument: scope entries become
//    parameters of the compiled callback, so they shadow the broken global. The getter is read
//    after p5 has created the hook for this build.
//
// A browser test (tests/e2e/engine.spec.ts) checks this keeps working. Recheck on p5 upgrades.
import p5 from './p5.ts';

type StrandsGraphics = p5.Graphics & {
  _runStrandsInGlobalMode?: boolean;
  buildFilterShader(callback: string, scope?: object): p5.Shader;
};

export function buildFilterShaderFromSource(gpu: p5.Graphics, source: string): p5.Shader {
  const g = gpu as StrandsGraphics;
  const previous = g._runStrandsInGlobalMode;
  g._runStrandsInGlobalMode = true;
  try {
    return g.buildFilterShader(source, {
      get filterColor() {
        return (p5.prototype as unknown as { filterColor: unknown }).filterColor;
      },
    });
  } finally {
    g._runStrandsInGlobalMode = previous;
  }
}
