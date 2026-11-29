# Interactive Camera Cookbook

A browser tool for PSAM 3805 Remixing the Camera: connect blocks into an interactive camera,
see it run live, and copy out a readable p5.js sketch. See `SPEC.md` and `PLAN.md`.

## Develop

```sh
npm install
npx playwright install   # once, for browser tests
npm run dev              # dev server
npm run ci               # lint, format, typecheck, unit tests, build, browser tests
```

Camera access needs HTTPS or `localhost`.
