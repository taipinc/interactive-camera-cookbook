// The Cloudflare Worker: the save service on /api/saves, and the app itself (static files from
// `dist/`) for everything else, including save links like /s/k7f2q9m. See README "Deploy".
// Built by `vite build --config vite.worker.config.ts` into dist-worker/worker.js, because the
// block definitions it validates against import their source text with Vite's `?raw`.
import { handleSaveApi, MemoryStore, RateLimiter, type SaveEnv } from './api.ts';

interface Env extends SaveEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

// Per Worker instance: a simple limit, not a global one (SPEC: "a simple rate limit per IP").
const limiter = new RateLimiter();

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const address = request.headers.get('cf-connecting-ip') ?? 'unknown';
    const api = await handleSaveApi(request, env, { address, limiter });
    return api ?? env.ASSETS.fetch(request);
  },
};

// For the local preview server, which runs this built file with an in-memory store.
export { handleSaveApi, MemoryStore, RateLimiter };
