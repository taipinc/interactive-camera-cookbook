# Interactive Camera Cookbook: Spec and Development Plan

Nov 29, 2026 · @Shabtai Pinchevsky

## Overview

The Interactive Camera Cookbook is a browser tool where students build an interactive camera by connecting blocks, see it run live, and copy out a complete, readable p5.js sketch.

- **Course:** PSAM 3805 Remixing the Camera.
- **Audience:** students who have just finished 3 weeks of p5.js. They know `setup()`, `draw()`, variables, conditionals, loops, `map()`, mouse and keyboard events, and basic pixel access. They will not write their own modifiers.
- **Purpose:** remixing instead of building from zero. Students explore how digital images can be changed by connecting existing parts, then take the generated code and continue in the p5.js editor.
- **Core model:** four equal component types, Feed, Input, Axis and Modifier, connected by cables into a Results node.
- **This document:** the spec for version 1.0 and a staged development plan. Each stage is a self-contained prompt for a coding agent, with acceptance criteria.

## Components and contracts

Any block connects to any compatible block because every block of a type follows one contract. Two kinds of data flow through the graph: **images** (Feed to Modifier to Results) and **values** (Input to Axis to Modifier parameters).

&#91;embedded content: the Basic recipe as a graph · 5 blocks, 2 cable types\]

The Basic recipe: mouse x becomes a 0 to 1 value that sets Pixelate's block size, while the webcam image passes through Pixelate to Results.

| Component | Receives | Produces | Contract |
| --- | --- | --- | --- |
| Feed | nothing | one image per frame | Outputs a buffer at the fixed working size. Handles its own setup (permissions, file loading). |
| Input | user or system events | named raw values | Each value declares its range, e.g. `x: 0 to width`. Buttons and keys output 0 or 1. |
| Axis | one Input value | one value from 0 to 1 | Normalizes and shapes the value: range, invert, curve, smoothing, threshold, toggle. |
| Modifier | one image + parameters | one image, same size | Each parameter declares its range and default. A connected Axis maps 0 to 1 into that range. Unconnected parameters use their default or a value set by hand. |
| Results | one image in v1 | the final canvas | Draws the image to the canvas, scaled to fit. Multi-layer blending comes later. |

**Frame order.** Every frame runs in the same order: update Inputs, compute Axes, run Modifiers in graph order, draw Results.

**Working size.** All image processing runs at a fixed small size (default 160 by 120, with 320 by 240 as an option) and is scaled up for display. This keeps chained pixel loops fast in plain JavaScript.

**Stateful blocks.** Some blocks keep memory between frames (smoothing in an Axis, an oscillator's phase, later delay or frame difference). Each block instance owns its own state.

**Lifecycle.** Each block type defines `setup` (once), `update` or `process` (every frame) and, where needed, `teardown` (when removed). This leaves room for asynchronous blocks such as AI detection later.

**Cables.** Image cables and value cables use different colors and the same thickness. The stream can be animated along the cable to show the direction of flow. A cable can only connect compatible ports: image to image port, value to value port.

## Interface

The screen is a multi-column board with a properties panel on the right and a code panel the student can open beside or below it.

**Columns.** Four columns, left to right: Feed, Input, Axis, Modifiers, followed by a Results node at the end. Each column lists the blocks added to it and ends with an **Add +** button.

**Add menu.** Add + opens the list of block types for that column. Each entry shows its name, a one-line description, and a visual example of what it does (a short looping clip or a live preview on a sample image).

**Blocks.** Each block shows its name, its ports, and a small live thumbnail. For Feeds and Modifiers the thumbnail is the image it outputs. For Inputs and Axes it is a small live readout of the value (a moving bar or dot). Clicking a block selects it and opens its properties.

**Properties panel.** Shows the selected block's settings. For an Axis, this includes which Input value it reads, its shaping options, and which Modifier parameters it connects to. For a Modifier, it lists each parameter with a manual slider and its connected Axis, if any, and the Run on: Pixels | Shader switch when the Modifier provides both. Blocks can be renamed and removed here.

**Cables.** Drawn between columns as curves. Two colors, one for image and one for value cables, same thickness, with an optional animated stream showing direction. Cables can be created by dragging from port to port, or by choosing connections in the properties panel. Both must work.

**Code panel.** Shows the generated p5.js sketch, updated live as the graph changes. Selecting a block highlights its lines in the code. Clicking a line in the code selects the block that produced it. A **Copy code** button copies the full sketch.

**Results and play view.** The Results node shows the large live preview. A **Play** view hides the board and shows only the result, full screen. This is the view used when opening a saved setup on a phone.

**Recipes.** A Recipes menu loads example setups as starting points. A very simple basic recipe loads by default when the Cookbook opens.

**Mobile.** Editing the graph is designed for laptops. On phones, the Play view must work well, with touch replacing the mouse and a front/back camera choice.

## Visual design

The look is minimal: simple cards, clear type, very few labels, and color doing most of the work. The reference below (CivLab's map of the San Francisco government) is the model for its simplicity and use of color, not something to copy.

- **Background and cards.** A warm light-gray background with white cards, large rounded corners and generous padding. No shadows, gradients or heavy borders.
- **Type.** One clean sans-serif typeface, regular weight for most text, semibold only for names. Small sizes for secondary text.
- **Few words.** A block card shows its name, its thumbnail and at most one value. Everything else lives in the properties panel.
- **One color per component type.** Feed, Input, Axis and Modifier each get their own color, used for the column header, the card outline and the ports. A selected block is filled with a light tint of its color, the way the reference highlights connected nodes.
- **Cables.** Thin lines with small arrowheads, in the image and value colors. The animated stream is a subtle motion along the line, not a busy effect.
- **Column headers.** Short uppercase labels in the column's color, like the reference's ring labels.
- **The preview is the hero.** The Results preview and the block thumbnails are the largest and most colorful things on screen; the interface stays quiet around them.

Reference screenshots:

&#91;image: Reference: white cards on a warm gray background beside a graph of colored shapes in rings\]

&#91;image: Reference: a selected node with thin colored connection lines and tinted highlights\]

## Preview engine and generated code

The Cookbook has two outputs from one graph: a preview engine that runs the graph live inside the tool, and a code generator that writes a flat p5.js sketch for the student to copy.

**Block definitions.** Each block type is defined once, in one file, with: its ports and parameters, its runtime behavior for the engine, and its code template for the generator. Keeping both in one place stops them drifting apart.

**p5.js version.** The preview engine and the generated code both target the same p5.js 2.x version (2.4.0, pinned). Generated sketches are p5.js 2.x code.

**Shared pixel functions.** A modifier's core pixel function is written once, in student-level style (plain loops over `pixels`, no classes or arrow functions). The engine calls it, and the generator copies its source text into the sketch. This makes the preview and the exported code behave the same.

**Pixels or Shader: two ways to run a Modifier.** A Modifier type provides one or both implementations of the same effect:

- **Pixels**: a shared pixel function as above, running on the CPU. This is what the course mainly teaches: it shows what an image algorithm actually does.
- **Shader**: a p5.strands filter callback (`buildFilterShader`) running on the GPU. Faster, more abstract, and better practice. It follows the same Modifier contract (one image in, one image out at the same size, the same declared parameters), and its callback is written once, in the same plain style as pixel functions (a named function, no classes or arrow functions). Each parameter is read inside the callback with `let <parameter> = uniformFloat();`, and each block sets its own values with `setUniform()` before `filter()`, so one shader serves every block of that type, just as one pixel function does. The engine builds and applies it, and the generator copies its source text into the sketch.

Each effect is **one block type** (one Invert, one Pixelate), never two. When a type provides both implementations, each block instance has a **Run on: Pixels | Shader** setting, defaulting to Pixels. Switching it keeps the block, its parameters and its cables, so students can compare the two in one click: the preview, the frame rate and the generated code all change, and nothing else does. A type that provides only one implementation shows no switch.

A chain can mix both. The image is moved between the CPU and the GPU only where the chain needs it, and the generator writes those transfer lines only when needed. The 30 fps target applies to mixed chains too.

**Generated code rules.**

- Runs unchanged when pasted into the p5.js web editor, with no extra files or libraries in v1. The first line names the p5.js version the sketch was made for, so students can select it in the editor.
- Uses only what students learned: global variables, `setup()`, `draw()`, `createCapture()`, `loadPixels()`, `updatePixels()`, `map()`, `constrain()`, `for` loops, `if`, and simple functions.
- Exception for shaders: when a Modifier runs on Shader, the sketch may also use `buildFilterShader`, `filterColor`, `uniformFloat`, `setUniform()`, `getTexture`, `filter()`, a WebGL graphics or framebuffer for the working image, and the strands helpers that block needs. Each strands function gets a short plain-English comment explaining it. A graph where every Modifier runs on Pixels produces CPU-only code with no WebGL.
- Only the selected implementation of each Modifier is written (Pixels or Shader), never both.
- Fixed sections in this order, each with a comment header: settings, FEED, INPUT, AXIS, MODIFIERS, RESULTS, then modifier functions (pixel functions and strands callbacks). Each strands shader is built once in `setup()` and applied with `filter()` at its place in the chain.
- Every block gets a readable, unique name taken from its label in the Cookbook, such as `webcam1` or `pixelate1`, so students can find it. The label is turned into a valid JavaScript name (letters, digits and `_`, not starting with a digit), and a name that would clash with JavaScript, p5.js or the sketch's own names gets a number added (a block labeled `image` becomes `image1`).
- Each block's code starts with a one-line comment saying what it does in plain English.
- A modifier function is written once even when used by several blocks. Each block passes its own parameters.
- Only code for blocks in the graph is included. No dead code, no unused helpers.
- The generator records which lines belong to which block, for highlighting in the code panel.

**Example output** for webcam, mouse x, one Axis and one Pixelate modifier:

```javascript
// Made with the Interactive Camera Cookbook · p5.js 2.4.0
let W = 160; // working width
let H = 120; // working height
let webcam1;
let frame; // the image passed from modifier to modifier

function setup() {
  createCanvas(640, 480);
  pixelDensity(1);
  // FEED: webcam1, the computer's camera, mirrored like a selfie
  webcam1 = createCapture(VIDEO, { flipped: true });
  webcam1.size(W, H);
  webcam1.hide();
}

function draw() {
  // INPUT: mouse1, the mouse position
  let mouse1X = mouseX;

  // AXIS: axis1, mouse1 x turned into a number from 0 to 1
  let axis1 = constrain(map(mouse1X, 0, width, 0, 1), 0, 1);

  // FEED: take this frame's picture from the camera
  frame = webcam1.get();

  // MODIFIER: pixelate1, block size from 1 to 20, controlled by axis1
  pixelate(frame, floor(map(axis1, 0, 1, 1, 20)));

  // RESULTS: draw the frame to fill the canvas
  image(frame, 0, 0, width, height);
}

// Pixelate: paint each block with the color of its top-left pixel
function pixelate(img, size) {
  img.loadPixels();
  for (let y = 0; y < img.height; y += size) {
    for (let x = 0; x < img.width; x += size) {
      let i = (x + y * img.width) * 4;
      for (let dy = 0; dy < size && y + dy < img.height; dy++) {
        for (let dx = 0; dx < size && x + dx < img.width; dx++) {
          let j = (x + dx + (y + dy) * img.width) * 4;
          img.pixels[j] = img.pixels[i];
          img.pixels[j + 1] = img.pixels[i + 1];
          img.pixels[j + 2] = img.pixels[i + 2];
        }
      }
    }
  }
  img.updatePixels();
}
```

**Consistency check.** For every recipe, an automated test runs the generated sketch and the engine on the same still image and compares the output pixels. Modifiers running on Pixels must match exactly. Modifiers running on Shader are compared in a real browser (not a simulated DOM), with a small per-channel tolerance for GPU rounding. For a Modifier that provides both implementations, the test also compares Pixels against Shader on the same image, within the same tolerance, so both stay the same algorithm.

## Version 1.0 blocks and recipes

Version 1.0 covers the basics: three Feeds, five Inputs, one Axis type with shaping options, and a starting set of Modifiers in a single linear chain. The Modifier list below is a starting proposal; its final contents and categories, and which Modifiers provide Pixels, Shader or both, will be decided while building.

**Feeds**

| Block | Settings |
| --- | --- |
| Webcam | Camera choice (front or back on phones), mirror on or off (on by default) |
| Image file | File picker. Not stored in saves; a saved setup asks for the file again. |
| Video file | File picker, loop, playback speed. Not stored in saves. |

**Inputs**

| Block | Values it outputs |
| --- | --- |
| Mouse | x, y, pressed (0 or 1). Touch acts as the mouse on phones. |
| Keyboard | pressed (0 or 1) for a chosen key; arrow keys as a left/right and up/down value |
| Oscillator | value, with wave shape (sine, triangle, square, saw) and speed |
| Slider | value from an on-screen slider |
| Button | pressed (0 or 1) from an on-screen button |

**Axis**, one block type with these settings: source (which Input value), input range (filled in from the Input, editable), invert, curve (linear, ease in, ease out), smoothing, steps (snap to a number of levels), and for 0 or 1 values a hold or toggle mode. Output is always 0 to 1. One Axis can drive several parameters.

**Modifiers (starting proposal)**

| Block | Parameters |
| --- | --- |
| Brightness and contrast | brightness, contrast |
| Invert | amount |
| Threshold | level |
| Posterize | levels |
| Color channels | red, green, blue amounts |
| Pixelate | block size |
| Mirror | direction, position of the mirror line |
| Shift | horizontal and vertical offset, with wrap-around |

**Chain in v1.** Modifiers run as one linear stack in the order shown in the Modifiers column, and students can reorder them by dragging. The image cables of the chain are wired automatically: adding a Modifier appends it, removing one joins its neighbors, and reordering rewires the stack. Students choose which Feed starts the chain (in the Results properties). Results receives one image. Several Feeds may exist, but only one chain reaches Results.

**Recipes**

- **Basic** (loads by default): Webcam to Results, plus one Modifier (for example Pixelate) driven by Mouse x through one Axis.
- 3 or 4 more examples that each show one idea, such as an oscillator pulsing a threshold, keyboard toggles switching modifiers on, or two axes from the mouse controlling two parameters. Final recipes to be written by Shabtai.

## Saving and sharing

Saves are stored in the cloud under a short code, with no accounts, and are deleted automatically after 30 days. Students who want something permanent take the generated code elsewhere. This is built in the last stage of v1, so it is ready when students start using the Cookbook.

- **What is saved:** the graph as JSON (blocks, settings, cables, labels) with a schema version number. No images, video or personal data. Image and video Feeds save their settings only and ask for the file again when opened.
- **Code:** 7 characters from an alphabet without look-alike characters (no 0, O, 1, l, I).
- **Link:** for example `cookbook.example/s/k7f2q9m`, plus a QR code on screen for opening it on a phone.
- **Opening:** on a laptop the link opens the editor with the graph loaded. On a phone it opens in Play view, with a button to see the graph.
- **Saves don't change:** saving again creates a new code. The save dialog shows the expiry date.
- **Backend:** a small serverless function with key-value storage that supports automatic expiry, for example Cloudflare Workers with KV (`expirationTtl` of 30 days). Free tier is enough at class scale.
- **Limits:** maximum save size of 64 KB, a schema check before storing, short length limits on labels, and a simple rate limit per IP address.
- **Old saves:** the loader accepts older schema versions, and upgrades them where it can.

## Technical constraints and scope

The Cookbook is a static web app with one small serverless function for saves. Everything else runs in the student's browser.

**Stack (recommended, the coding agent may propose alternatives)**

- TypeScript with Vite, and a light UI framework such as React or Svelte for the board and panels.
- Cables drawn as an SVG layer over the columns.
- The preview engine uses p5.js in instance mode, at the same p5 version the generated code targets.
- Hosting on a static host with HTTPS (required for camera access), for example Cloudflare Pages next to the save function.
- Unit tests for block definitions and the generator, and browser tests (Playwright) for the main flows.

**Targets**

- Current Chrome, Safari (including iPhone) and Firefox.
- At least 30 frames per second at 160 by 120 with 4 modifiers on a typical student laptop.
- Changing a setting updates the preview without restarting the camera.

**Edge cases to handle**

- Camera permission denied or no camera: a clear message, and a built-in sample image as the Feed.
- A video file the browser can't play, or a file that is too large: a clear message.
- Removing a block removes its cables. A parameter whose Axis is removed goes back to its manual value.
- Cables that would create a loop are refused.
- No WebGL in the browser: Modifiers set to Shader run on Pixels instead (the preview never breaks), and the Run on switch shows Shader as unavailable with a short hint.
- A Modifier with no image coming in passes nothing and shows an empty thumbnail.
- Window resize changes mouse ranges; Axis ranges update to match.

**Out of scope for v1, planned later**

- Multi-layer Results with blend mode, opacity and order per layer
- Several Feeds used at the same time (planned for 2.0)
- AI inputs such as head and hand position, and other inputs taken from the camera image
- Feedback (previous frame as a Feed)
- Branching graphs
- Student-written modifiers, accounts, downloading files, and editing the code to change the graph

**Open questions**

- ~~Which p5.js version does the course teach?~~ Decided: the latest p5.js, pinned at 2.4.0 (Nov 2026). p5.strands may be used later for some effects.
- Final list and categories of Modifiers (including which provide Pixels, Shader or both), and the example recipes.
- Where the code panel sits: beside the properties panel, below the board, or as a tab.
- Domain name for hosting and save links.
