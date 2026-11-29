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
- Tests: Vitest + Testing Library (`src/**/*.test.ts(x)`), Playwright (`tests/e2e/`, Chromium,
  Firefox and WebKit).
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
block's engine logic in one place and its codegen in another. Planned layout (later stages may
refine it):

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
  recipes/       recipe graphs as JSON
  ui/            React board, columns, properties panel, cables, code panel (stage 3+)
  debug/         temporary stage 1 debug page (debug.html), removed in stage 3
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
(`src/engine/compile.ts`, which passes in the p5 helpers listed in `PIXEL_HELPERS`), and the
generator copies it. ESLint enforces the style on these folders: one function declaration per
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

Each effect is **one block type**, never an "X" and an "X (shader)" pair. When a type provides
both, each block instance has a `runOn: 'pixels' | 'shader'` setting, default `'pixels'`.
Switching keeps the block, its parameters and its cables; only the implementation changes (in
the engine without restarting anything, and in the generated code). A type with one
implementation has no switch. The generator writes only the selected implementation.

Mixed chains are allowed. Move the image between CPU (`p5.Image` + `pixels`) and GPU (WebGL
graphics/framebuffer) only at kind boundaries, and the generator emits transfer lines only when
needed. Shaders are built once (engine: per block type and context; sketch: in `setup()`), never
per frame. Keep 30 fps with mixed chains.

See `src/shaders/invert.js` for the shape. In a generated sketch the pattern is:

```js
gpu = createGraphics(W, H, WEBGL); // in setup()
invertShader = gpu.buildFilterShader(invertFilter); // in setup()

gpu.image(frame, -W / 2, -H / 2); // in draw(): frame to the GPU
invertShader.setUniform('amount', 1);
gpu.filter(invertShader);
frame = gpu.get(); // back to the CPU, only when the next step needs it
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
engine runs on the debug page. Both get the same fake camera (`createCapture` patched to return a
still image) and the same mouse position, then the working-size `frame` is compared. The still
images are a generated test pattern, plus the local photo `D757-144.jpg` when present (it is
git-ignored, so CI uses the pattern only). To cover a new block, add a case to that file.

### 4b. Code templates and the generator

Feeds, Inputs, Axes and Results carry a `code` template in their definition file, next to their
engine behavior (see `CodeLines` in `src/blocks/types.ts`). Modifiers need none: the generator
writes their call from the parameters and copies the selected implementation's source. Only
blocks on the image chain that reaches Results, and the Axes/Inputs driving them, produce code;
Inputs write only the values in use. `generateSketch` also returns `lineOwners` (for each line,
the block ids that produced it; a shared function belongs to every block using it). The Basic
recipe's output must equal the SPEC.md example exactly (a unit test checks it); if you change
either, change both. After a p5 upgrade, regenerate the p5 name list:
`node scripts/p5-globals.mjs > src/codegen/p5Globals.ts`.

### 5. Edge cases (SPEC: Technical constraints and scope)

Camera denied or missing → clear message + built-in sample image. Unplayable or too-large video
→ clear message. Removing a block removes its cables. Loops are refused. A Modifier with no
input image passes nothing and shows an empty thumbnail. Window resize updates mouse ranges and
the Axis ranges follow.

## p5.js 2.4.0 quirks (recheck on every p5 upgrade)

- **Strands in instance mode** needs a WEBGL graphics, the private `_runStrandsInGlobalMode`
  flag, and the `filterColor` hook passed through strands' `scope` argument. All of this is in
  `src/engine/strands.ts`, and only there. Global-mode sketches need none of it.
- **`img.copy(capture, ...)` crashes** (`p5.Image.copy` reads the video's internal canvas before
  it exists). Use `capture.get()` instead. This also applies to generated code.
- **The ES module build expects a global `p5`** (e.g. `MediaElement.get()`). `src/engine/p5.ts`
  defines it. The engine imports p5 only through that file.
- `MediaElement.get()` is missing from p5's TypeScript types (it exists at runtime).

## Performance

At least 30 fps at 160×120 with 4 modifiers on a student laptop. Per-frame work (preview,
thumbnails, value readouts) must not go through React re-renders; the engine draws straight into
canvases that React only mounts. React state holds the graph, not per-frame values.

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
- Every new block needs a definition file, unit tests and a consistency test. Modifiers also need
  a pixel function, a strands callback, or both.
- Which v1 Modifiers provide Pixels, Shader or both is decided while building (open question in
  SPEC.md).
- Keep `npm run ci` green before calling a stage done.
