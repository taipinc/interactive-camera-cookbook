/* eslint-disable @typescript-eslint/no-explicit-any -- test bodies are loose JSON */
import basic from '../recipes/basic.json';
import { handleSaveApi, MAX_SAVE_BYTES, MemoryStore, RateLimiter, type SaveEnv } from './api.ts';
import { CODE_ALPHABET, codeFromPath, isCode, newCode } from './codes.ts';
import worker from './worker.ts';

/** A save service with a clock the test moves by hand. */
function service(ttl?: string, limiter = new RateLimiter()) {
  let now = Date.UTC(2026, 10, 29, 12);
  const store = new MemoryStore(() => now);
  const env: SaveEnv = { SAVES: store, SAVE_TTL_SECONDS: ttl };
  const call = async (method: string, path: string, body?: string, address = '1.2.3.4') => {
    const response = await handleSaveApi(
      new Request(`https://cookbook.test${path}`, { method, body }),
      env,
      { address, limiter, now },
    );
    return { status: response!.status, body: (await response!.json()) as Record<string, any> };
  };
  return {
    save: (body: unknown, address?: string) =>
      call('POST', '/api/saves', typeof body === 'string' ? body : JSON.stringify(body), address),
    open: (code: string) => call('GET', `/api/saves/${code}`),
    wait: (seconds: number) => (now += seconds * 1000),
    now: () => now,
  };
}

describe('save service', () => {
  it('saves a graph under a new code and opens it again', async () => {
    const s = service();
    const saved = await s.save(basic);
    expect(saved.status).toBe(201);
    expect(isCode(saved.body.code)).toBe(true);
    const opened = await s.open(saved.body.code);
    expect(opened.status).toBe(200);
    expect(opened.body.graph).toEqual(basic);
    // Saving again makes a new code: saves never change.
    expect((await s.save(basic)).body.code).not.toBe(saved.body.code);
  });

  it('keeps saves for 30 days by default', async () => {
    const s = service();
    const saved = await s.save(basic);
    expect(new Date(saved.body.expiresAt).getTime() - s.now()).toBe(30 * 24 * 60 * 60 * 1000);
    s.wait(29 * 24 * 60 * 60);
    expect((await s.open(saved.body.code)).status).toBe(200);
    s.wait(2 * 24 * 60 * 60);
    expect((await s.open(saved.body.code)).status).toBe(404);
  });

  it('expires saves after a short expiry setting (60 seconds)', async () => {
    const s = service('60');
    const saved = await s.save(basic);
    s.wait(59);
    expect((await s.open(saved.body.code)).status).toBe(200);
    s.wait(2);
    const gone = await s.open(saved.body.code);
    expect(gone.status).toBe(404);
    expect(gone.body.error).toMatch(/no save with the code .* may have expired/);
  });

  it('refuses a save over 64 KB with a clear message', async () => {
    const big = { ...basic, padding: 'x'.repeat(MAX_SAVE_BYTES) };
    const refused = await service().save(big);
    expect(refused.status).toBe(413);
    expect(refused.body.error).toMatch(/too big to save \(65 KB; the limit is 64 KB\)/);
  });

  it('refuses anything that is not a valid setup, saying why', async () => {
    const s = service();
    expect((await s.save('not json')).body.error).toBe(
      "This isn't a Cookbook setup, so it can't be saved.",
    );
    const unknown = structuredClone(basic) as any;
    unknown.blocks.push({ id: 'x1', type: 'teleporter', label: 'x1' });
    const refused = await s.save(unknown);
    expect(refused.status).toBe(400);
    expect(refused.body.error).toMatch(/^This setup can't be saved: .*teleporter/);
    const loop = structuredClone(basic) as any;
    loop.cables.push({
      from: { block: 'pixelate1', port: 'image' },
      to: { block: 'pixelate1', port: 'image' },
    });
    expect((await s.save(loop)).status).toBe(400);
    expect((await s.save({ schemaVersion: 99 })).status).toBe(400);
  });

  it('refuses names longer than 24 characters', async () => {
    const graph = structuredClone(basic) as any;
    graph.blocks[0].label = 'a'.repeat(25);
    const refused = await service().save(graph);
    expect(refused.status).toBe(400);
    expect(refused.body.error).toMatch(/longer than 24 characters/);
  });

  it('limits how often one address can save', async () => {
    const s = service(undefined, new RateLimiter(2, 60_000));
    expect((await s.save(basic)).status).toBe(201);
    expect((await s.save(basic)).status).toBe(201);
    const third = await s.save(basic);
    expect(third.status).toBe(429);
    expect(third.body.error).toMatch(/Too many saves/);
    expect((await s.save(basic, '5.6.7.8')).status).toBe(201); // another address
    s.wait(61);
    expect((await s.save(basic)).status).toBe(201);
  });

  it('answers 404 for codes that do not exist or are malformed', async () => {
    const s = service();
    expect((await s.open('k7f2q9m')).status).toBe(404);
    expect((await s.open('K7F2Q9M')).status).toBe(404); // not in the alphabet
  });
});

describe('save codes', () => {
  it('are 7 characters with no look-alikes', () => {
    for (const ch of '0O1lIo') expect(CODE_ALPHABET).not.toContain(ch);
    for (let i = 0; i < 200; i++) {
      const code = newCode();
      expect(code).toHaveLength(7);
      expect(isCode(code)).toBe(true);
    }
  });

  it('are read from save links', () => {
    expect(codeFromPath('/s/k7f2q9m')).toBe('k7f2q9m');
    expect(codeFromPath('/s/k7f2q9m/')).toBe('k7f2q9m');
    expect(codeFromPath('/s/k7f2q90')).toBeNull(); // has a 0
    expect(codeFromPath('/')).toBeNull();
  });
});

describe('the Worker', () => {
  it('serves the app for everything but the save service', async () => {
    const assets = { fetch: vi.fn(async () => new Response('app')) };
    const env = { SAVES: new MemoryStore(), ASSETS: assets };
    const page = await worker.fetch(new Request('https://cookbook.test/s/k7f2q9m'), env);
    expect(await page.text()).toBe('app');
    const api = await worker.fetch(
      new Request('https://cookbook.test/api/saves', {
        method: 'POST',
        body: JSON.stringify(basic),
      }),
      env,
    );
    expect(api.status).toBe(201);
  });
});
