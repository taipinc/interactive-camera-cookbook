// Runs the save service inside Vite's dev and preview servers, with an in-memory store, so
// saving works locally and in browser tests exactly as on Cloudflare (same handler code).
// Saves live until the server stops. SAVE_TTL_SECONDS shortens their life, to try expiry.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import type { Plugin, ViteDevServer } from 'vite';

type Api = typeof import('../src/save/api.ts');

export function saveService(): Plugin {
  let api: Api | null = null;
  let store: InstanceType<Api['MemoryStore']> | null = null;
  let limiter: InstanceType<Api['RateLimiter']> | null = null;

  const middleware =
    (load: () => Promise<Api>) =>
    async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
      if (!req.url?.startsWith('/api/saves')) return next();
      try {
        api ??= await load();
        store ??= new api.MemoryStore();
        limiter ??= new api.RateLimiter();
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const request = new Request(`http://${req.headers.host ?? 'localhost'}${req.url}`, {
          method: req.method,
          headers: req.headers as Record<string, string>,
          body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks),
        });
        const response = await api.handleSaveApi(
          request,
          { SAVES: store, SAVE_TTL_SECONDS: process.env.SAVE_TTL_SECONDS },
          { address: req.socket.remoteAddress ?? 'local', limiter },
        );
        if (!response) return next();
        res.statusCode = response.status;
        response.headers.forEach((value, key) => res.setHeader(key, value));
        res.end(Buffer.from(await response.arrayBuffer()));
      } catch (error) {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: String(error) }));
      }
    };

  return {
    name: 'cookbook-save-service',
    configureServer(server: ViteDevServer) {
      // Dev: Vite compiles the handler (and the block definitions' `?raw` imports) on the fly.
      server.middlewares.use(
        middleware(() => server.ssrLoadModule('/src/save/api.ts') as Promise<Api>),
      );
    },
    configurePreviewServer(server) {
      // Preview: the built Worker itself (npm run build makes it).
      const file = pathToFileURL(`${process.cwd()}/dist-worker/worker.js`).href;
      server.middlewares.use(middleware(() => import(/* @vite-ignore */ file) as Promise<Api>));
    },
  };
}
