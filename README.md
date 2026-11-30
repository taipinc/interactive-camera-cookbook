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

`npm run dev` and `npm run preview` include the save service, with saves kept in memory until
the server stops (`SAVE_TTL_SECONDS=60 npm run dev` makes them expire after a minute).

## Try it on a phone

Camera access on a phone needs HTTPS. With [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)
installed (`brew install cloudflared`), in two terminals:

```sh
npm run build && npm run preview -- --port 4173
cloudflared tunnel --url http://localhost:4173
```

Open the `https://….trycloudflare.com` address it prints. While that server uses port 4173,
run the browser tests on another one: `E2E_PORT=4174 npm run test:e2e`.

## Deploy (Cloudflare Workers + KV)

One Worker serves the app and the save service; saves live in Workers KV and are deleted
automatically after 30 days. The free plan is enough for a class.

1. Log in (once): `npx wrangler login`
2. Create the store for saves (once):
   ```sh
   npx wrangler kv namespace create SAVES
   ```
   Paste the `id` it prints into `wrangler.jsonc`, in place of `PASTE_THE_KV_NAMESPACE_ID_HERE`.
3. Build and deploy:
   ```sh
   npm run build
   npx wrangler deploy
   ```
   It prints the address, e.g. `https://interactive-camera-cookbook.<account>.workers.dev`.
   Save links look like `<address>/s/k7f2q9m`.
4. Optional: a custom domain, under the Worker's **Settings → Domains & Routes** in the
   Cloudflare dashboard.

To check expiry on the real service, set `SAVE_TTL_SECONDS` to `"60"` in `wrangler.jsonc`,
deploy, save, and open the link after a minute or two (KV can take up to a minute longer to
forget a key). Set it back to `"2592000"` (30 days) and deploy again.

**Limits** (in `src/save/api.ts`): saves up to 64 KB; the same schema check the app uses on
load; names up to 24 characters; at most 60 saves per address in 10 minutes. The rate limit is
counted per Worker instance, so it is a brake, not a wall. A class behind one school network
shares one address, which is why the limit is generous.
