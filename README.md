# Interactive Camera Cookbook

Build an interactive camera in the browser by connecting blocks, see it run live, and copy out
a readable [p5.js](https://p5js.org) sketch that does the same thing.

**Try it:** https://interactive-camera-cookbook.tai-shabtai.workers.dev/

The Cookbook was made for PSAM 3805 _Remixing the Camera_. Students wire a camera to effects
and controls without writing code first, then read and change the code it writes for them.

## How it works

A setup is a row of blocks, joined by cables:

| Block        | What it does                                                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Feed**     | Where the picture comes from: webcam (front or back camera), an image file or a video file                                                                   |
| **Input**    | Something that changes: mouse or touch, keyboard, an oscillator, an on-screen slider or button                                                               |
| **Axis**     | Turns an input into a number from 0 to 1, with range, flip, curve, smoothing, steps, and hold or toggle                                                      |
| **Modifier** | An effect on the picture: brightness and contrast, invert, threshold, posterize, color channels, pixelate, mirror, shift, blur (box, gaussian, motion, zoom) |
| **Results**  | The live preview                                                                                                                                             |

Every Modifier can run on **Pixels** (plain loops over the image's pixels, the way the course
teaches image algorithms) or as a **Shader** on the graphics card (p5.strands). Both give the
same picture.

The code panel shows the generated sketch as you build. Selecting a block highlights its lines,
and clicking a line selects its block. **Copy code** gives a sketch that runs unchanged in the
p5.js web editor (p5.js 2.4.0).

Also:

- **Recipes:** example setups to start from.
- **Play view:** shows only the picture, full screen. On phones the Cookbook opens in Play view,
  and touch acts as the mouse.
- **Save:** stores a setup under a short code, with a link and a QR code for opening it on a
  phone. Saves are deleted after 30 days.

## Privacy

The camera picture, and any image or video file you choose, stays in your browser: nothing is
uploaded. A save holds only the setup itself (blocks, settings, names, and the _names_ of any
files used), with no account and no personal details. Anyone with a save's link can open it, so
don't put personal information in block names.

## Run it locally

Needs [Node.js](https://nodejs.org) 22 or newer.

```sh
npm install
npm run dev
```

Open the address it prints. Camera access needs `localhost` or HTTPS. The local server includes
the save service, with saves kept in memory until it stops.

To try it on a phone, the phone needs an HTTPS address. One way is a temporary
[Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/):

```sh
npm run build && npm run preview -- --port 4173
cloudflared tunnel --url http://localhost:4173   # in a second terminal
```

## Tests

```sh
npx playwright install   # once
npm run ci               # lint, format, types, unit tests, build, browser tests
```

The browser tests run in Chromium and WebKit. Among them, a consistency test runs each block's
live preview and its generated sketch on the same picture and checks they match.

## Deploy

The Cookbook runs as one [Cloudflare Worker](https://developers.cloudflare.com/workers/), which
serves the app and the save service. Saves are stored in
[Workers KV](https://developers.cloudflare.com/kv/), which deletes them after 30 days. The free
plan is enough for a class.

1. Log in: `npx wrangler login`
2. Create the store for saves: `npx wrangler kv namespace create SAVES`. Put the `id` it prints
   in `wrangler.jsonc`, under `kv_namespaces`.
3. Build and deploy: `npm run build && npx wrangler deploy`

To run the built Worker locally first, use `npx wrangler dev`. `SAVE_TTL_SECONDS` in
`wrangler.jsonc` sets how long saves are kept (at least 60 seconds). The save limits are in
`src/save/api.ts`:

- saves up to 64 KB;
- a schema check before storing;
- names up to 24 characters;
- a simple rate limit per address.

## Project

- `src/blocks/`: one file per block type, holding its ports, settings, live behavior and code
  template.
- `src/pixels/` and `src/shaders/`: each Modifier's pixel function and shader, copied as they
  are into generated sketches.
- `src/engine/`: the live preview.
- `src/codegen/`: the sketch writer.
- `src/ui/`: the interface.
- `src/save/`: the save service and the Worker.

`SPEC.md` describes the tool, `PLAN.md` the order it was built in, and `AGENTS.md` the rules for
changing it, including how to add a block.

## License

[MIT](LICENSE)
