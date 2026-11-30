# AGENTS.md

Guide for coding agents working on the Interactive Camera Cookbook. `SPEC.md` is the source of
truth; `PLAN.md` lists the build stages. Read the spec sections a stage names before starting it.
If this file and `SPEC.md` disagree, the spec wins. Fix this file.

## What we are building

A browser tool for students who have done 3 weeks of p5.js. They connect blocks (Feed, Input,
Axis, Modifier) into a Results node, see it run live, and copy out a flat, readable p5.js sketch.
One graph, two outputs: a **preview engine** (runs live in the tool) and a **code generator**
(writes the sketch). They must behave the same.

## Stack

- TypeScript (strict) + Vite + React 19. npm, Node version in `.nvmrc`.
- **p5.js 2.4.0**, pinned exactly. The preview engine uses p5 in **instance mode**. Generated
  code is p5.js 2.x code for the same version. `src/p5Version.ts` holds the version as `P5_VERSION`. A unit test
  keeps it equal to `package.json`. To upgrade p5, change both, then re-run the consistency
  tests. p5 2.x ships its own types; do not add `@types/p5` (it covers 1.x).
- Cables: an SVG layer over the columns.
- Tests: Vitest + Testing Library (`src/**/*.test.ts(x)`), Playwright (`tests/e2e/`, Chromium
  and WebKit; Firefox is skipped for now). Timing tests (`*.speed.ts`) run alone after the rest.
- Commands: `npm run dev`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`,
  `npm run ci` (everything CI runs).

## Core model (SPEC: Components and contracts)

| Type     | Receives               | Produces                                                                    |
| -------- | ---------------------- | --------------------------------------------------------------------------- |
| Feed     | nothing                | one image per frame, at working size                                        |
| Input    | user or system events  | named raw values, each with a declared range (buttons/keys: 0 or 1)         |
| Axis     | one Input value        | one value from 0 to 1 (range, invert, curve, smoothing, steps, hold/toggle) |
| Modifier | one image + parameters | one image, same size. Each parameter declares range and default             |
| Results  | one image (v1)         | the canvas, image scaled to fit                                             |

- Two cable kinds: **image** (Feed → Modifier → Results) and **value** (Input → Axis →
  Modifier parameter). Only compatible ports connect. Cables that would form a loop are refused.
- A connected Axis maps 0 to 1 onto the parameter's range. An unconnected parameter uses its
  default or its manual value. Removing an Axis returns the parameter to its manual value.
- **Frame order, every frame:** update Inputs → compute Axes → run Modifiers in graph order →
  draw Results.
- **Working size:** fixed 160×120 (320×240 option); all pixel work happens at this size, scaled
  up for display.
- **State:** each block _instance_ owns its own state (smoothing, oscillator phase, …). No state
  shared between instances, no module-level mutable state in block files.
- **Lifecycle:** `setup` (once), `update`/`process` (every frame), `teardown` (on removal, where
  needed). Design for asynchronous blocks later (e.g. AI detection).
- v1 chain: Modifiers form one linear stack in column order; one chain reaches Results.
- Changing a setting must not restart the camera.
- The graph is saved as JSON with a schema version. Loaders accept older versions and upgrade.

## Architecture rules

### 1. One definition file per block type

Each block type is defined **once, in one file**, holding all of:

- its ports and parameters (with ranges and defaults),
- its runtime behavior for the engine (`setup` / `update` or `process` / `teardown`),
- its code template for the generator.

Engine behavior and code template sit side by side so they cannot drift apart. Never put one
block's engine logic in one place and its codegen in another. Layout:

```
src/
  blocks/        one file per block type: feeds/, inputs/, axis/, modifiers/, results/
                 + types.ts (definition format) and registry.ts (all types)
  pixels/        pixel functions, one plain .js file each (copied into sketches)
  shaders/       p5.strands filter callbacks, one plain .js file each (copied into sketches)
  engine/        runtime.ts (frame order, lifecycle; no p5), engine.ts (p5 wiring),
                 compile.ts (runs pixel sources), strands.ts + p5.ts (p5 workarounds)
  codegen/       generate.ts (sketch + line owners), names.ts, p5Globals.ts (generated)
  graph/         graph model, JSON schema + version, validation, upgrades
  recipes/       recipe graphs as JSON, listed in index.ts
  save/          save service (api.ts), its Cloudflare Worker (worker.ts), codes, app client
  ui/            React board: model.ts (board state + editing rules), columns, properties panel
                 CodePanel.tsx + highlight.ts: the sketch, highlighted with a small built-in
                 tokenizer (no library); line highlighting comes only from `lineOwners`
```

### 2. Shared pixel functions in student-level style

A modifier's core pixel function is written **once** and used in two ways: the engine calls it,
and the generator copies its **source text** into the sketch. So these functions must:

- be plain `function name(img, ...params) { ... }` declarations, with no classes, no arrow
  functions, no closures over outside variables, no imports used inside the body;
- loop over `img.pixels` with plain `for` loops, between `img.loadPixels()` and
  `img.updatePixels()`;
- use only what students know: `let`, `for`, `if`, arithmetic, `floor`, `constrain`, `map`, and
  similar p5 globals;
- avoid TypeScript-only syntax inside the body, since the source text must be valid p5.js. Keep the
  text clean and readable: it is shown to students.
- have a one-line plain-English comment above them (it is copied too).

The source text must survive the build unchanged, so never use `fn.toString()` (minifiers rewrite
it). Mechanism: each function is its own plain `.js` file in `src/pixels/` (or `src/shaders/`),
imported into its definition with Vite's `?raw` suffix. The engine compiles that same text
(`src/engine/compile.ts`, which passes in the helpers listed in `PIXEL_HELPERS`), and the
generator copies it. The engine's helpers (`plainHelpers`) are exact copies of p5 2.4.0's own
formulas, not the p5 instance's methods: the module build wraps every p5 method in an argument
check that made pixel loops several times slower (WebKit: 66 ms vs 10 ms for four blurs), and
`p5.min.js` has no such wrapper. Copy p5's formula exactly when adding one (same operations, same
order), or the consistency test fails. ESLint enforces the style on these folders: one function declaration per
file, no arrow functions, classes, imports or exports, and only the listed p5 names. To allow a
new p5 helper, add it to both `PIXEL_HELPERS` and the ESLint globals.

### 2b. Pixels or Shader: one block, two implementations

A Modifier type provides **one or both** implementations of the same effect:

- **Pixels**: a shared pixel function (rule 2), CPU. The main teaching path.
- **Shader**: a p5.strands filter callback for `buildFilterShader`, GPU. Same Modifier contract
  (one image in, one image out, same size, the same declared parameters). The callback is a plain
  named function with no parameters and no arrow functions, in its own file in `src/shaders/`.
  Each parameter is read as `let <param id> = uniformFloat();` (the variable name becomes the
  uniform name), and each block sets its values with `shader.setUniform('<param id>', value)`
  before `filter()`. So one shader per type serves every block, like one pixel function. The
  engine builds and applies it; the generator copies its source text. A unit test checks every
  parameter has its `uniformFloat()` line.

**Kinds (variants).** A Modifier can offer several kinds of one effect, chosen in its properties
(block setting `variant`; first option is the default): Blur has Box, Gaussian, Motion and Zoom;
Mirror has one per side. Each kind has its own functions (`boxBlur`/`boxBlurFilter`…) and lists
the parameters it uses; the others are hidden, get no port, and are ignored by the engine and the
generator (cables into them stay, harmlessly). Use `implementationsOf`, `activeParams` and
`variantOf` (`src/blocks/types.ts`), never `def.implementations`/`def.params` directly. Every
Modifier in v1 provides both Pixels and Shader for every kind.

Each effect is **one block type**, never an "X" and an "X (shader)" pair. When a type provides
both, each block instance has a `runOn: 'pixels' | 'shader'` setting, default `'pixels'`.
Switching keeps the block, its parameters and its cables; only the implementation changes (in
the engine without restarting anything, and in the generated code). A type with one
implementation has no switch. The generator writes only the selected implementation.

Mixed chains are allowed. Move the image between CPU (`p5.Image` + `pixels`) and GPU (WebGL
graphics/framebuffer) only at kind boundaries, and the generator emits transfer lines only when
needed. Shaders are built once (engine: per block type and context; sketch: in `setup()`), never
per frame. Keep 30 fps with mixed chains.

Consecutive Shader steps stay on the GPU: one upload before the first, then only `filter()`
calls. In the engine (`src/engine/runtime.ts`), the image comes back to the CPU only before a
Pixels step (or for a second block taking the same image); Results and Shader thumbnails draw
straight from the GPU surface, because reading pixels back makes the CPU wait for the GPU. The
engine filters inside a `p5.Framebuffer`, which avoids p5 copying the canvas on every filter. The
generated sketch writes the upload once per run and `frame = gpu.get()` once at its end.

See `src/shaders/invert.js` for the shape. In a generated sketch the pattern is:

```js
gpu = createGraphics(W, H, WEBGL); // in setup()
gpuFrame = createImage(W, H); // in setup(): one image reused for every upload
invertShader = gpu.buildFilterShader(invertFilter); // in setup()

gpuFrame.set(0, 0, frame); // in draw(): frame to the GPU, before the first Shader step
gpu.clear();
gpu.image(gpuFrame, -W / 2, -H / 2);
invertShader.setUniform('amount', 1);
gpu.filter(invertShader); // further Shader steps: setUniform + filter only
frame = gpu.get(); // back to the CPU, once, after the last Shader step
```

### 3. Generated code rules (copied from SPEC.md, must all hold)

- Runs unchanged when pasted into the p5.js web editor, with no extra files or libraries in v1. The
  first line names the p5.js version (`// Made with the Interactive Camera Cookbook · p5.js 2.4.0`).
- Uses only what students learned: global variables, `setup()`, `draw()`, `createCapture()`,
  `loadPixels()`, `updatePixels()`, `map()`, `constrain()`, `for` loops, `if`, and simple
  functions.
- Exception for shaders: when a Modifier runs on Shader, the sketch may also use
  `buildFilterShader`, `filterColor`, `uniformFloat`, `getTexture`, `filter()`, a WebGL graphics
  or framebuffer for the working image, and the strands helpers that block needs. Each strands
  function gets a short plain-English comment. A graph where every Modifier runs on Pixels
  produces CPU-only code with no WebGL.
- Only the selected implementation of each Modifier is written (Pixels or Shader), never both.
- Fixed sections in this order, each with a comment header: settings, FEED, INPUT, AXIS,
  MODIFIERS, RESULTS, then modifier functions (pixel functions and strands callbacks). Each
  strands shader is built once in `setup()` and applied with `filter()` at its place in the chain.
- Every block gets a readable, unique name taken from its label in the Cookbook, such as
  `webcam1` or `pixelate1`, so students can find it. Labels are turned into valid JS names; names clashing
  with JS, p5 (`src/codegen/p5Globals.ts`) or the sketch's own names get a number (`image` →
  `image1`).
- Each block's code starts with a one-line comment saying what it does in plain English.
- A modifier function is written once even when used by several blocks. Each block passes its
  own parameters.
- Only code for blocks in the graph is included. No dead code, no unused helpers.
- The generator records which lines belong to which block, for highlighting in the code panel.

The Basic recipe's output should closely match the example in SPEC.md. The generated sketch must
work in p5.js 2.4.0 (the web editor needs that version selected).

### 4. Consistency

For every recipe and every block, an automated test runs the engine and the generated sketch on
the same still image and compares the output pixels. A block is not done until its test passes.
Modifiers running on Pixels must match exactly. Modifiers running on Shader are compared in a
real browser (Playwright, not jsdom) with a small per-channel tolerance for GPU rounding. A
Modifier with both implementations is also tested Pixels-vs-Shader on the same image, within
that tolerance, so the two stay the same algorithm.

How it runs (`tests/e2e/consistency.spec.ts`): the generated sketch is served like the p5.js web
editor serves it (an `index.html` loading `p5.min.js`, then `sketch.js`, global mode), and the
engine runs in the app. Both get the same fake camera (`createCapture` patched to return a
still image) and the same mouse position, then the working-size `frame` is compared. The still
images are a generated test pattern, plus the local photo `D757-144.jpg` when present (it is
git-ignored, so CI uses the pattern only). To cover a new block, add a case to that file. Cases
can serve files (an Image or Video file feed: a PNG or a recorded WebM of the still image) and
hold keys down. Pixels-vs-Shader for every kind of every Modifier is `tests/e2e/modifiers.spec.ts`.
Inputs that read the clock or keys (Oscillator, Keyboard) and every Axis setting combination are
also checked in unit tests that run the generated lines against the engine
(`src/blocks/inputs/inputs.test.ts`, `src/blocks/axis/axis.test.ts`).

### 4b. Code templates and the generator

Feeds, Inputs, Axes and Results carry a `code` template in their definition file, next to their
engine behavior (see `CodeLines` in `src/blocks/types.ts`). Modifiers need none: the generator
writes their call from the parameters and copies the selected implementation's source. Only
blocks on the image chain that reaches Results, and the Axes/Inputs driving them, produce code;
Inputs write only the values in use. `CodeLines` can also add named functions after `draw()`
(a Button's press handler) and ask for `async function setup()` (`asyncSetup`, for
`await loadImage(...)`). Strings in code are single-quoted (`jsString`). A block's variables are
its name plus an ending (`mouse1X`, `axis1Smooth`, `button1Down`); `uniqueName` refuses a name
whose endings would clash (a block called "key" would make `keyPressed`, a p5 event).
`generateSketch` also returns `lineOwners` (for each line,
the block ids that produced it; a shared function belongs to every block using it). The Basic
recipe's output must equal the SPEC.md example exactly (a unit test checks it); if you change
either, change both. After a p5 upgrade, regenerate the p5 name list:
`node scripts/p5-globals.mjs > src/codegen/p5Globals.ts`.

### 5. Edge cases (SPEC: Technical constraints and scope)

- **Camera denied or missing:** a clear message, and the built-in sample picture as the Feed
  (`src/engine/sample.ts`, a scene drawn in code, also used for the add menu's examples).
  p5 2.4.0 only logs a camera failure, so the Webcam block watches the one `getUserMedia` call
  `createCapture` makes (`src/blocks/feeds/webcam.ts`).
- **Feed messages:** Feeds report trouble through `problem(state)`; the engine collects it in
  `FrameResult.problems`, and the Results node shows it.
- **Files:** Image and Video file feeds keep the file only in memory
  (`src/blocks/feeds/media.ts`); the graph stores its name, and a loaded setup asks for the
  file again. Files over 25 MB (pictures) or 300 MB (videos) are refused when chosen. Video
  errors are caught on p5's `<source>` elements (they never reach the video element).
- **Graph rules:** removing a block removes its cables; a parameter whose Axis is removed goes
  back to its manual value; loops are refused.
- **No input image:** a Modifier passes nothing and shows an empty thumbnail.
- **No WebGL:** Shader steps run on Pixels, and the Run on switch says why.
- **Window resize:** mouse ranges update, and Axis ranges follow.

Every edge case has a browser test in `tests/e2e/edges.spec.ts`.

### 6. Adding a Modifier (checklist)

Most of the work is the effect itself; the generator, the add menu and the definition tests
pick a new Modifier up on their own. Use an existing Modifier as the model: `threshold` for a
simple one, `blur` for one with several kinds.

1. **Pixel function:** `src/pixels/<name>.js`, student style (rule 2): one plain
   `function <name>(img, ...params)` with a one-line comment above it, parameters in the order
   they are declared. It works in place on `img.pixels`; copy the pixels first
   (`let original = img.pixels.slice();`) if it reads neighbors.
2. **Shader:** `src/shaders/<name>.js`, a `function <name>Filter()` p5.strands callback with
   `let <param id> = uniformFloat();` for each parameter, in the same order. It must give the
   same picture as the pixel function: sample at pixel centers, clamp at the edges as the pixel
   function does, and round with `floor(x + 0.5)` on both sides (GLSL's `round` differs at
   halves).
3. **Parameter ids:** never a GLSL built-in name (`length`, `distance`, `step`, `mix`…); it
   breaks the shader. Give it another id and keep the label (Blur's "length" is `trail`).
4. **Helpers:** a p5 helper not yet listed (like `floor`, `constrain`, `exp`) goes in
   `PIXEL_HELPERS` and `plainHelpers` in `src/engine/compile.ts`, copied exactly from p5's own
   formula, and in the ESLint globals for `src/pixels` (`eslint.config.js`). Shader names go in
   the ESLint globals for `src/shaders`.
5. **Definition:** `src/blocks/modifiers/<name>.ts` with name, one-line description,
   parameters (label, range, default, `integer` where needed) and both implementations, or
   `variants` for several kinds (each lists the parameters it uses). Defaults should visibly
   do something.
6. **Register** it in `src/blocks/registry.ts` (menu order follows the registry).
7. **Tests:**
   - Add each kind, with parameters away from their defaults, to `kinds` in
     `tests/e2e/modifiers.spec.ts` (Pixels against Shader). This list is not automatic.
   - Add it to a case in `tests/e2e/consistency.spec.ts` (engine against sketch), on Pixels
     and on Shader.
   - Add a pixel-function behavior test in `src/blocks/modifiers/modifiers.test.ts` if it has
     a simple checkable property (a flat image stays flat, a known pixel's value…).
8. **Speed:** keep 4 Modifiers at 160 by 120 above 30 fps on Pixels; check with the frame time
   shown under the preview.
9. Run `npm run ci`.

New Feeds and Inputs follow the same idea (one definition file with engine behavior and code
template side by side, registered, with a consistency case). Inputs that depend on time or keys
also get a unit test that runs their generated lines against the engine
(`src/blocks/inputs/inputs.test.ts`).

## p5.js 2.4.0 quirks (recheck on every p5 upgrade)

- **Strands in instance mode** needs a WEBGL graphics, the private `_runStrandsInGlobalMode`
  flag, and the `filterColor` hook passed through strands' `scope` argument. All of this is in
  `src/engine/strands.ts`, and only there. Global-mode sketches need none of it.
- **`img.copy(capture, ...)` crashes** (`p5.Image.copy` reads the video's internal canvas before
  it exists). Use `capture.get()` instead. This also applies to generated code.
- **The ES module build expects a global `p5`** (e.g. `MediaElement.get()`). `src/engine/p5.ts`
  defines it. The engine imports p5 only through that file.
- `MediaElement.get()` is missing from p5's TypeScript types (it exists at runtime).
- **The module build checks the arguments of every p5 call** (friendly errors). The engine turns
  it off (`p5.disableFriendlyErrors = true` in `src/engine/p5.ts`), matching `p5.min.js`.
- **Shader uniforms named like GLSL built-ins** (`length`, `distance`…) break the shader. Blur's
  "length" parameter has the id `trail` for this reason. Strands handles `for` loops with uniform
  bounds and `if`, and has `exp`, `round`, `mod`, `radians`, `sin`, `cos` and the like.
- **`keyIsDown` takes key names** in 2.x (`keyIsDown('a')`, `keyIsDown(LEFT_ARROW)` where
  `LEFT_ARROW` is `'ArrowLeft'`).
- `createSlider`/`createButton`/`createVideo` put their element in the sketch's parent node; in
  the engine that is the preview, so Slider and Button controls appear under the picture there,
  as in the sketch. Muted videos may autoplay; `volume(0)` is not muted (use `elt.muted`).
- **WebGL keeps one texture per image drawn, forever** (`renderer.textures` is a `Map` keyed by
  the image). Drawing each frame's new `p5.Image` into a WEBGL graphics leaks one texture per
  frame. Always upload through one reused image (`gpuFrame.set(0, 0, frame)`), in the engine and
  in generated code. The consistency test checks the sketch's texture count stays flat.
- **`img.copy()` doesn't mark the image as changed**, so its GPU texture isn't re-uploaded. Use
  `img.set(0, 0, source)` (which does) for anything going to the GPU.
- **Drawing a WebGL canvas into a 2D canvas** is cheap on real GPUs (WebKit + Apple GPU: about
  0.25 ms) but very slow on software WebGL (SwiftShader in headless Chromium: about 13 ms). Speed
  tests skip software WebGL.

## Recipes and Play view

Recipes are graph JSON in `src/recipes/`, listed in `src/recipes/index.ts` (Basic first: it
loads on open). Each recipe is also a case in the consistency test (keep that list in step);
both sides there get the same fixed `millis()`, for time-based blocks. Play view (`?play`, the
Play button, and phones by default) keeps the same engine and only unmounts the board, so
nothing restarts. On laptops it also asks for real full screen; leaving full screen leaves Play
view. Touch acts as the mouse through p5's pointer events; the canvas has `touch-action: none`
there. "Switch camera" sets the chain Feed's camera (back: not mirrored).

## Saving (SPEC: Saving and sharing)

`src/save/api.ts` is the whole save service (`POST /api/saves`, `GET /api/saves/<code>`), as a
plain `Request → Response` handler with a small key-value interface. It runs as a Cloudflare
Worker with KV in production (`src/save/worker.ts`, built separately into `dist-worker/` by
`vite.worker.config.ts`, because it validates saves with the app's own `loadGraph` and block
definitions, which use `?raw` imports), and inside Vite's dev and preview servers with an
in-memory store (`scripts/save-dev-server.ts`). So browser tests exercise the built Worker.
Codes are in `src/save/codes.ts`; the app opens `/s/<code>` on load (`src/App.tsx`). Expiry
is KV's `expirationTtl` (`SAVE_TTL_SECONDS`, 60 at least); the in-memory store honours it too,
and `src/save/api.test.ts` checks it with a moving clock. Error messages are sentences for
students and come from the service; the dialog shows them as they are.

## Performance

At least 30 fps at 160×120 with 4 modifiers on a student laptop (`tests/e2e/speed.speed.ts`
checks a typical chain with a Gaussian blur). Extreme Pixels settings can fall below that (four
Gaussian blurs at radius 10: about 24 fps in WebKit); Shader handles them at 60. Per-frame work (preview,
thumbnails, value readouts) must not go through React re-renders; the engine draws straight into
canvases that React only mounts (`Engine.setThumbnail`, `Engine.onFrame`). React state holds the
graph, not per-frame values. Thumbnails are drawn every other frame. Cables are re-measured each
animation frame and only rewritten when a port moved (`src/ui/CableLayer.tsx`).

## Visual design (SPEC: Visual design)

Minimal: warm light-gray background, white cards with large rounded corners and generous
padding, no shadows, gradients or heavy borders. One sans-serif (Inter), regular weight, semibold
only for names. Very few words on cards. One color per component type (column header, card
outline, ports), with a light tint fill for the selected block. Thin cables with small arrowheads,
image and value colors. The Results preview is the hero. Colors live as CSS variables in
`src/styles/tokens.css`. Use them, don't hardcode colors.

## Out of scope for v1

Multi-layer Results/blending, AI or camera-derived inputs, feedback, branching graphs,
student-written modifiers, accounts, file downloads, editing code to change the graph.

## Working agreements

- Build only what the current stage asks for.
- Every new block needs a definition file, unit tests and a consistency test. Every v1
  Modifier provides both Pixels and Shader; keep it that way (checklist in rule 6).
- Open items and the next steps are in `PLAN.md`, "Next session".
- Keep `npm run ci` green before calling a stage done.
