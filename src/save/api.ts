// The save service (SPEC: "Saving and sharing"): stores a graph under a short code for 30 days.
// One handler for every place it runs: the Cloudflare Worker in production (src/save/worker.ts),
// and the dev and preview servers (vite.config.ts), which give it an in-memory store.
//
//   POST /api/saves         body: the graph as JSON  → 201 { code, expiresAt }
//   GET  /api/saves/<code>                           → 200 { graph, expiresAt }
//
// Errors are JSON { error: "<a sentence for the student>" } with a fitting status.
import { registry } from '../blocks/registry.ts';
import { loadGraph } from '../graph/graph.ts';
import type { Graph } from '../graph/types.ts';
import { isCode, newCode } from './codes.ts';

/** The part of Cloudflare's KV the service uses (an in-memory one stands in for it locally). */
export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options: { expirationTtl: number }): Promise<void>;
}

export interface SaveEnv {
  SAVES: KeyValueStore;
  /** Seconds a save is kept. Default 30 days; KV's shortest is 60 (used to test expiry). */
  SAVE_TTL_SECONDS?: string;
}

export const MAX_SAVE_BYTES = 64 * 1024;
export const DEFAULT_TTL_SECONDS = 30 * 24 * 60 * 60;
const MAX_LABEL = 24; // the same limit as renaming a block (src/ui/model.ts)
const MAX_BLOCKS = 80;
const MAX_CABLES = 240;
const MAX_TEXT = 120; // any other text in settings, e.g. a file name

/** A simple per-address limit: at most `max` saves in `windowMs`. */
export class RateLimiter {
  private readonly hits = new Map<string, number[]>();
  constructor(
    readonly max = 60,
    readonly windowMs = 10 * 60 * 1000,
  ) {}

  allow(address: string, now: number): boolean {
    const recent = (this.hits.get(address) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.max) {
      this.hits.set(address, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(address, recent);
    if (this.hits.size > 10_000) this.hits.clear(); // never grow without bound
    return true;
  }
}

/** What a stored save looks like. */
interface Stored {
  graph: Graph;
  savedAt: string;
  expiresAt: string;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
const refuse = (status: number, error: string) => json(status, { error });

/** Limits beyond the graph's own rules: label lengths, counts, text lengths. */
export function limitProblem(graph: Graph): string | null {
  if (graph.blocks.length > MAX_BLOCKS) return `It has more than ${MAX_BLOCKS} blocks.`;
  if (graph.cables.length > MAX_CABLES) return `It has more than ${MAX_CABLES} cables.`;
  for (const block of graph.blocks) {
    if (typeof block.label !== 'string' || block.label.trim() === '') {
      return 'A block has no name.';
    }
    if (block.label.length > MAX_LABEL) {
      return `The name "${block.label.slice(0, 30)}…" is longer than ${MAX_LABEL} characters.`;
    }
    if (block.id.length > 40) return 'A block id is too long.';
    const text = JSON.stringify(block.settings ?? {});
    for (const value of Object.values(block.settings ?? {})) {
      if (typeof value === 'string' && value.length > MAX_TEXT) {
        return `A setting of ${block.label} is longer than ${MAX_TEXT} characters.`;
      }
    }
    if (text.length > 2000) return `The settings of ${block.label} are too large.`;
  }
  return null;
}

/**
 * Handles a save-service request, or returns null when the path isn't the service's (the caller
 * then serves the app). `address` is the client's IP address, for the rate limit.
 */
export async function handleSaveApi(
  request: Request,
  env: SaveEnv,
  options: { address: string; limiter: RateLimiter; now?: number },
): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/saves')) return null;
  const now = options.now ?? Date.now();
  const ttl = Math.max(60, Number(env.SAVE_TTL_SECONDS) || DEFAULT_TTL_SECONDS);

  if (url.pathname === '/api/saves' && request.method === 'POST') {
    if (!options.limiter.allow(options.address, now)) {
      return refuse(
        429,
        'Too many saves from this network in the last few minutes. Wait a little and try again.',
      );
    }
    const text = await request.text();
    const bytes = new TextEncoder().encode(text).length;
    if (bytes > MAX_SAVE_BYTES) {
      return refuse(
        413,
        `This setup is too big to save (${Math.ceil(bytes / 1024)} KB; the limit is ${MAX_SAVE_BYTES / 1024} KB).`,
      );
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return refuse(400, "This isn't a Cookbook setup, so it can't be saved.");
    }
    const loaded = loadGraph(parsed, registry); // the same schema check the app uses
    if (!loaded.ok) {
      return refuse(400, `This setup can't be saved: ${loaded.reason.split('\n')[0]}`);
    }
    const limit = limitProblem(loaded.value);
    if (limit) return refuse(400, `This setup can't be saved: ${limit}`);

    // Saves never change: each save gets a new code. Try again on the rare clash.
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = newCode();
      if ((await env.SAVES.get(code)) !== null) continue;
      const stored: Stored = {
        graph: loaded.value,
        savedAt: new Date(now).toISOString(),
        expiresAt: new Date(now + ttl * 1000).toISOString(),
      };
      await env.SAVES.put(code, JSON.stringify(stored), { expirationTtl: ttl });
      return json(201, { code, expiresAt: stored.expiresAt });
    }
    return refuse(500, "Couldn't find a free code. Please try again.");
  }

  const match = /^\/api\/saves\/([^/]+)$/.exec(url.pathname);
  if (match && request.method === 'GET') {
    const code = match[1] as string;
    const missing = `There's no save with the code ${code}. Saves are kept for 30 days, so it may have expired.`;
    if (!isCode(code)) return refuse(404, missing);
    const value = await env.SAVES.get(code);
    if (value === null) return refuse(404, missing);
    const stored = JSON.parse(value) as Stored;
    return json(200, { graph: stored.graph, expiresAt: stored.expiresAt });
  }

  return refuse(405, 'Not something the save service does.');
}

/** An in-memory store with expiry, for the dev and preview servers and for tests. */
export class MemoryStore implements KeyValueStore {
  private readonly items = new Map<string, { value: string; expires: number }>();
  constructor(private readonly clock: () => number = Date.now) {}

  async get(key: string): Promise<string | null> {
    const item = this.items.get(key);
    if (!item) return null;
    if (this.clock() >= item.expires) {
      this.items.delete(key);
      return null;
    }
    return item.value;
  }

  async put(key: string, value: string, options: { expirationTtl: number }): Promise<void> {
    this.items.set(key, { value, expires: this.clock() + options.expirationTtl * 1000 });
  }
}
