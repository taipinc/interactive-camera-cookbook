## Development plan

The build runs in 9 stages, each one a prompt to give the coding agent in order. Each stage ends with something you can open and try. Before stage 0, export this document as Markdown and save it in the repository as `SPEC.md`. Every prompt refers to it.

The core engine and code generator come first, so the hardest part is proven before any interface work. Cloud saving comes last, as agreed.

### Stage 0: Project setup

```text
Read SPEC.md. Set up the project: TypeScript + Vite, the UI framework you recommend (explain the choice in one paragraph), p5.js at the version named in SPEC.md, unit tests, Playwright browser tests, linting, and a CI workflow that runs them. Write AGENTS.md summarizing the architecture rules from SPEC.md: one definition file per block type holding ports, parameters, engine behavior and code template; shared pixel functions written in student-level style; generated code must follow the "Generated code rules". Don't build features yet.
```

Done when:

- [ ] The dev server runs and CI passes on an empty app
- [ ] AGENTS.md exists and matches the spec

### Stage 1: Graph model and preview engine

```text
Read SPEC.md, sections "Components and contracts" and "Preview engine and generated code". Build the graph data model (blocks, ports, parameters, cables, as JSON with a schema version) and the block definition format. Build the preview engine: the fixed frame order, the fixed working size, per-block state, and the setup/update/teardown lifecycle. Implement only these blocks: Webcam feed, Mouse input, Axis (source, range, invert only), Pixelate and Invert modifiers, Results. Add a temporary debug page that loads the Basic recipe from JSON and shows the result. No board UI yet.
```

Done when:

- [ ] The debug page shows the webcam, pixelated by mouse x, at 30 fps or more
- [ ] Unit tests cover the model, the Axis math and the frame order
- [ ] Changing a parameter in the JSON at runtime does not restart the camera

### Stage 2: Code generator

```text
Read SPEC.md, section "Preview engine and generated code". Build the code generator for the blocks from stage 1. Follow every rule in "Generated code rules". The output for the Basic recipe should closely match the example in SPEC.md. Record which lines belong to which block. Add the consistency test: run the engine and the generated sketch on the same still image and compare the pixels. Show the generated code on the debug page.
```

Done when:

- [ ] Generated code pasted into the p5.js web editor runs with no changes
- [ ] The consistency test passes for every block
- [ ] Two Pixelate blocks produce one `pixelate` function, called twice

### Stage 3: Board, columns and properties panel

```text
Read SPEC.md, sections "Interface" and "Visual design" (including the reference screenshots). Build the board: the four columns (Feed, Input, Axis, Modifiers), the Results node with the large preview, the Add + button and add menu (names and descriptions for now, visual examples come in stage 6), selecting blocks, the properties panel with all settings for the stage 1 blocks (including the Webcam's mirror setting, on by default, and the Run on: Pixels | Shader switch for Modifiers that have both, with Shader unavailable when the browser has no WebGL). The image chain is wired automatically in column order; the Results properties choose the Feed. The app opens with the Basic recipe and has a Clear board button, and renaming and removing blocks. Connections are made in the properties panel for now. Replace the debug page.
```

Done when:

- [ ] The Basic recipe can be built from an empty board using only the interface
- [ ] Removing a block cleans up its connections, following the edge-case rules
- [ ] Browser test covers adding, connecting and removing blocks

### Stage 4: Cables and live thumbnails

```text
Read SPEC.md, sections "Interface" and "Components and contracts". Draw cables as an SVG layer: two colors for image and value cables, same thickness, with an animated stream showing direction (with an option to turn the animation off). Allow connecting by dragging from port to port, as well as from the properties panel. Refuse incompatible connections and loops. Add live thumbnails to each block: images for Feeds and Modifiers, a small value readout for Inputs and Axes. Allow reordering Modifiers by dragging. Keep consecutive Shader Modifiers on the GPU: move the image back to the CPU only where the next step or a thumbnail needs it (thumbnails of Shader Modifiers can be drawn from the GPU).
```

Done when:

- [ ] Cables stay attached when columns scroll or the window resizes
- [ ] Thumbnails update live without dropping the preview below 30 fps
- [ ] Dragging an image cable onto a value port is refused with a visible hint
- [ ] Two or more Shader Modifiers in a row run faster than the same chain on Pixels

### Stage 5: Code panel

```text
Read SPEC.md, sections "Interface" (Code panel) and "Preview engine and generated code". Build the code panel with syntax highlighting, updating live as the graph changes. Selecting a block highlights its lines; clicking a line selects its block. Add the Copy code button. Use the line records from stage 2.
```

Done when:

- [ ] Every block's lines highlight correctly in the Basic recipe and a 4-modifier graph
- [ ] Copy code puts the full sketch on the clipboard

### Stage 6: Full v1 block catalog

```text
Read SPEC.md, section "Version 1.0 blocks and recipes". Add the remaining blocks: Image file and Video file feeds, Keyboard, Oscillator, Slider and Button inputs, all Axis settings, and the remaining modifiers. Each needs its engine behavior, code template, properties and a consistency test. Add the visual examples to the add menu, rendered on a built-in sample image.
```

Done when:

- [ ] Every block in the spec works in the preview and in pasted code
- [ ] Consistency tests pass for every block
- [ ] 30 fps or more with 4 modifiers at 160 by 120

### Stage 7: Recipes, Play view, phones and edge cases

```text
Read SPEC.md, sections "Interface" (Recipes, Results and play view, Mobile) and "Technical constraints and scope" (Edge cases). Add the Recipes menu with the Basic recipe loading by default and the example recipes. Build the Play view. Make Play view work on phones: touch as the mouse, front/back camera choice. Handle every edge case listed in the spec.
```

Done when:

- [ ] Play view works on an iPhone in Safari and on an Android phone in Chrome
- [ ] Denying camera permission shows the message and falls back to the sample image
- [ ] Every recipe loads and runs

### Stage 8: Cloud saving

```text
Read SPEC.md, section "Saving and sharing". Build the save function (serverless, key-value storage with 30-day automatic expiry), the Save dialog with the short code, link, QR code and expiry date, and loading from a link. Phones open saves in Play view. Add the size limit, schema check, label limits and rate limit. Include deployment instructions in the README.
```

Done when:

- [ ] A setup saved on a laptop opens on a phone by scanning the QR code
- [ ] Saves expire after 30 days (tested with a short expiry setting)
- [ ] Oversized or invalid saves are refused with a clear message

### After v1

Candidates for the next stages, in no fixed order: multi-layer Results with blending, AI inputs, camera-derived inputs, feedback, and branching.

## Next session

Stages 0 to 8 are built and v1 is live at
https://interactive-camera-cookbook.tai-shabtai.workers.dev/ (Cloudflare Worker + KV; see
README "Deploy"). Open items, roughly in order:

**To check on real devices**

- **Safari camera on iPhone:** before the fix, the camera didn't start after the permission
  prompt until the camera was switched. The fix (`src/blocks/feeds/webcam.ts`: muted video,
  and play() is retried while the stream stays paused) is untested on a real iPhone.
- **Android Chrome:** Play view, touch and camera switch haven't been tried on an Android
  phone yet (a Stage 7 done-when item).
- **Real expiry:** confirm KV expiry with `SAVE_TTL_SECONDS: "60"` (README "Deploy"), unless
  already done.
- **Firefox:** SPEC.md targets it, but it's untested and its browser tests are switched off
  (`playwright.config.ts`).

**Saving**

- **Update a save instead of making a new one each time** (Shabtai's request). This
  changes SPEC.md's "Saves don't change", so agree on the design and update the spec first.
  One idea: the first save returns a secret edit token, kept in the browser (`localStorage`)
  with the code. Saving again from that browser overwrites the same code and restarts its 30
  days. Anyone else's save still makes a new code, and the dialog says which happened.
- **A note in the Save dialog** that anyone with the link can open the save, and that block
  names and file names are part of it.
- **Rate limit:** it is counted per Worker instance (a brake, not a wall). The free KV plan
  allows 1,000 writes a day; if that is ever hit, use Cloudflare's rate-limiting binding, or
  the paid plan.

**Content and polish**

- **Final recipes:** the example recipes in `src/recipes/` are placeholders; Shabtai writes the
  final ones. Each must stay a case in `tests/e2e/consistency.spec.ts`.
- **Loading a recipe replaces the board** with no confirmation and no undo.
- **Small things:**
  - The Keyboard input also reacts while typing in a text field.
  - Long default names ("oscillator1") wrap on cards.
  - Extreme Pixels settings (four Gaussian blurs at radius 10) drop below 30 fps in WebKit.
- **Tooling:**
  - Wrangler isn't a devDependency (README uses `npx wrangler`); pin it if deploys need to be
    repeatable.
  - The video consistency case runs in Chromium only.
  - The build warns that the app bundle is large (p5.js); code-splitting is optional.
- **SPEC.md open questions now settled:**
  - Every Modifier provides both Pixels and Shader.
  - The code panel sits below the board.
  - The site is on workers.dev.

  Update SPEC.md to say so.
