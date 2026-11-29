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
  pixels/        shared student-style pixel functions (one per pixel modifier)
  engine/        preview engine: frame loop, per-instance state, lifecycle
  codegen/       sketch generator + line-to-block records
  graph/         graph model, JSON schema + version, validation, upgrades
  ui/            React board, columns, properties panel, cables, code panel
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

Keep the source text unchanged by the build (don't rely on transpiled `fn.toString()` output, which
minifiers rewrite). Stage 2 picks the mechanism, for example storing the source as a string or
importing it with `?raw`.

### 2b. Two kinds of Modifier: pixel and strands

Each Modifier type declares its kind:

- **pixel** (default): a shared pixel function (rule 2), CPU.
- **strands**: a p5.strands filter callback for `buildFilterShader`, GPU. Same Modifier contract
  (one image in, one image out, same size, declared parameters). The callback is written once, in
  the block's definition file, as a plain named function in the same readable style. The only
  arrow function allowed is the `uniformFloat(() => value)` form strands needs. The engine builds
  and applies it; the generator copies its source text. Same source-text rule as pixel functions.

Mixed chains are allowed. Move the image between CPU (`p5.Image` + `pixels`) and GPU (WebGL
graphics/framebuffer) only at kind boundaries, and the generator emits transfer lines only when
needed. Shaders are built once (engine: per block type and context; sketch: in `setup()`), never
per frame. Keep 30 fps with mixed chains.

```js
// strands callback shape (illustrative)
function invertShader() {
  let amount = uniformFloat(() => invert1Amount);
  filterColor.begin();
  let c = getTexture(filterColor.canvasContent, filterColor.texCoord);
  filterColor.set(mix(c, [1 - c.r, 1 - c.g, 1 - c.b, c.a], amount));
  filterColor.end();
}
```

### 3. Generated code rules (copied from SPEC.md, must all hold)

- Runs unchanged when pasted into the p5.js web editor, with no extra files or libraries in v1.
- Uses only what students learned: global variables, `setup()`, `draw()`, `createCapture()`,
  `loadPixels()`, `updatePixels()`, `map()`, `constrain()`, `for` loops, `if`, and simple
  functions.
- Exception for strands: when the graph contains a strands Modifier, the sketch may also use
  `buildFilterShader`, `filterColor`, `uniformFloat`, `getTexture`, `filter()`, a WebGL graphics
  or framebuffer for the working image, and the strands helpers that block needs. Each strands
  function gets a short plain-English comment. A graph without strands Modifiers produces
  CPU-only code with no WebGL.
- Fixed sections in this order, each with a comment header: settings, FEED, INPUT, AXIS,
  MODIFIERS, RESULTS, then modifier functions (pixel functions and strands callbacks). Each
  strands shader is built once in `setup()` and applied with `filter()` at its place in the chain.
- Every block gets a readable, unique name taken from its label in the Cookbook, such as
  `webcam1` or `pixelate1`, so students can find it.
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
Pixel Modifiers must match exactly. Strands Modifiers are compared in a real browser
(Playwright, not jsdom) with a small per-channel tolerance for GPU rounding.

### 5. Edge cases (SPEC: Technical constraints and scope)

Camera denied or missing → clear message + built-in sample image. Unplayable or too-large video
→ clear message. Removing a block removes its cables. Loops are refused. A Modifier with no
input image passes nothing and shows an empty thumbnail. Window resize updates mouse ranges and
the Axis ranges follow.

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
- Every new block: definition file + pixel function or strands callback (modifiers) + unit tests
  - consistency test.
- Which v1 Modifiers are pixel or strands is decided while building (open question in SPEC.md).
- Keep `npm run ci` green before calling a stage done.
