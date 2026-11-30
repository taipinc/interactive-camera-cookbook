// A small syntax highlighter for the generated sketches. They use a plain subset of JavaScript
// (see SPEC.md "Generated code rules"), so a tokenizer of a few rules is enough and keeps a
// highlighting library out of the bundle.
import type { ComponentType } from '../graph/types.ts';
import { P5_GLOBALS } from '../codegen/p5Globals.ts';

export type TokenKind = 'comment' | 'string' | 'number' | 'keyword' | 'builtin' | 'block' | 'plain';

export interface Token {
  kind: TokenKind;
  text: string;
  /** For a block's variable name: the block's component, so it takes that color. */
  component?: ComponentType;
}

const KEYWORDS = new Set(
  'let const var function return if else for while do break continue new of in typeof true false null undefined this'.split(
    ' ',
  ),
);
const BUILTINS = new Set([...P5_GLOBALS, 'Math']);

const TOKEN =
  /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\d+(?:\.\d+)?|[A-Za-z_$][\w$]*|\n|[^\S\n]+|[^\w\s]/y;

function kindOf(text: string, blocks: ReadonlyMap<string, ComponentType>): Token {
  const c = text[0] as string;
  if (text.startsWith('//') || text.startsWith('/*')) return { kind: 'comment', text };
  if (c === '"' || c === "'" || c === '`') return { kind: 'string', text };
  if (/\d/.test(c)) return { kind: 'number', text };
  if (/[A-Za-z_$]/.test(c)) {
    if (KEYWORDS.has(text)) return { kind: 'keyword', text };
    const component = blocks.get(text);
    if (component) return { kind: 'block', text, component };
    if (BUILTINS.has(text)) return { kind: 'builtin', text };
  }
  return { kind: 'plain', text };
}

/**
 * Splits code into lines of tokens. `blocks` maps each block's variable name to its component.
 * Joining every token's text, line by line with newlines, gives back the code exactly.
 */
export function highlightLines(
  code: string,
  blocks: ReadonlyMap<string, ComponentType> = new Map(),
): Token[][] {
  const lines: Token[][] = [[]];
  const push = (token: Token) => {
    // A token spanning lines (a block comment) is cut at each newline.
    token.text.split('\n').forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part) (lines[lines.length - 1] as Token[]).push({ ...token, text: part });
    });
  };
  let afterDot = false;
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < code.length) {
    const match = TOKEN.exec(code);
    if (!match) {
      // Unreachable with the catch-all rule, but never loop forever.
      push({ kind: 'plain', text: code.slice(TOKEN.lastIndex) });
      break;
    }
    const text = match[0];
    if (text === '\n') {
      lines.push([]);
      continue;
    }
    // `img.width` is the image's own width, not p5's `width`: properties stay plain.
    push(afterDot && /^[A-Za-z_$]/.test(text) ? { kind: 'plain', text } : kindOf(text, blocks));
    if (text.trim()) afterDot = text === '.';
  }
  return lines;
}
