// Files chosen for Image file and Video file feeds. They live only in this page's memory: a
// graph (and a save) holds just the file's name, so a saved setup asks for the file again.

export interface MediaFile {
  url: string;
  name: string;
}

const files = new Map<string, MediaFile>();
const listeners = new Set<() => void>();

/** Sets (or with null, forgets) the file a feed block shows. */
export function setMediaFile(blockId: string, file: Blob | null, name = ''): void {
  const old = files.get(blockId);
  if (old) URL.revokeObjectURL(old.url);
  if (file) files.set(blockId, { url: URL.createObjectURL(file), name });
  else files.delete(blockId);
  for (const listener of listeners) listener();
}

export function mediaFile(blockId: string): MediaFile | undefined {
  return files.get(blockId);
}

/** Called whenever a file is set or forgotten (for the properties panel). */
export function onMediaChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The file name a feed's code loads: the chosen file's, or a placeholder. */
export function fileNameOf(settings: Record<string, unknown> | undefined, fallback: string) {
  const name = settings?.fileName;
  return typeof name === 'string' && name.trim() ? name.trim() : fallback;
}
