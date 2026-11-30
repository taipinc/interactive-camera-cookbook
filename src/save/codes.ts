// Save codes (SPEC: "Saving and sharing"): 7 characters from an alphabet without look-alikes.
// Lowercase only, so a code read aloud or typed from a screen can't go wrong on case; no 0, o,
// 1, l (and so no capital O or I either).

export const CODE_ALPHABET = '23456789abcdefghijkmnpqrstuvwxyz';
export const CODE_LENGTH = 7;

/** A new random code, from a cryptographic random source. */
export function newCode(random: (count: number) => ArrayLike<number> = randomBytes): string {
  const bytes = Array.from(random(CODE_LENGTH));
  let code = '';
  // 32 letters: each byte's low 5 bits pick one, evenly.
  for (const byte of bytes) code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  return code;
}

function randomBytes(count: number): ArrayLike<number> {
  return crypto.getRandomValues(new Uint8Array(count));
}

export function isCode(text: string): boolean {
  return text.length === CODE_LENGTH && [...text].every((ch) => CODE_ALPHABET.includes(ch));
}

/** The code in a save link's path (`/s/k7f2q9m`), or null. */
export function codeFromPath(path: string): string | null {
  const match = /^\/s\/([^/]+)\/?$/.exec(path);
  return match && isCode(match[1] as string) ? (match[1] as string) : null;
}
