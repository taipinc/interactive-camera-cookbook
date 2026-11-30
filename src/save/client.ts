// The app's side of the save service (src/save/api.ts).
import type { Graph } from '../graph/types.ts';

export interface SavedSetup {
  code: string;
  link: string;
  expiresAt: Date;
}

const OFFLINE = "Couldn't reach the save service. Check the connection and try again.";

async function errorOf(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string };
    if (body.error) return body.error;
  } catch {
    // Not our JSON: fall through.
  }
  return OFFLINE;
}

/** The link that opens a save. */
export function saveLink(code: string): string {
  return `${window.location.origin}/s/${code}`;
}

export async function saveSetup(graph: Graph): Promise<SavedSetup> {
  let response: Response;
  try {
    response = await fetch('/api/saves', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(graph),
    });
  } catch {
    throw new Error(OFFLINE);
  }
  if (!response.ok) throw new Error(await errorOf(response));
  const { code, expiresAt } = (await response.json()) as { code: string; expiresAt: string };
  return { code, link: saveLink(code), expiresAt: new Date(expiresAt) };
}

/** The saved graph as stored (the app checks and upgrades it with loadGraph). */
export async function openSave(code: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`/api/saves/${encodeURIComponent(code)}`);
  } catch {
    throw new Error(OFFLINE);
  }
  if (!response.ok) throw new Error(await errorOf(response));
  return ((await response.json()) as { graph: unknown }).graph;
}
