// Turning Cookbook labels into readable, unique, safe JavaScript names (SPEC: Generated code
// rules). A name clashing with JavaScript, p5.js or the sketch's own names gets a number.
import { P5_GLOBALS } from './p5Globals.ts';

// prettier-ignore
const JS_RESERVED = [
  // keywords and literals
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do',
  'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import',
  'in', 'instanceof', 'new', 'null', 'return', 'super', 'switch', 'this', 'throw', 'true', 'try',
  'typeof', 'var', 'void', 'while', 'with', 'yield', 'let', 'static', 'implements', 'interface',
  'package', 'private', 'protected', 'public', 'await', 'async', 'of', 'arguments', 'eval',
  // browser globals a sketch is likely to touch
  'undefined', 'NaN', 'Infinity', 'Math', 'Number', 'String', 'Array', 'Object', 'Boolean',
  'JSON', 'Date', 'window', 'document', 'console', 'navigator', 'location', 'name', 'event',
  'screen', 'history', 'performance', 'self', 'top', 'parent', 'frames', 'status', 'origin',
];

/** Names the generated sketch itself defines, whatever the graph. */
export const SKETCH_NAMES = ['W', 'H', 'frame', 'gpu'];

export function reservedNames(): Set<string> {
  return new Set([...JS_RESERVED, ...P5_GLOBALS, ...SKETCH_NAMES]);
}

/** Keeps letters, digits and `_`; a name can't start with a digit. */
export function toIdentifier(label: string): string {
  let name = label.replace(/[^A-Za-z0-9_]/g, '');
  if (name === '') name = 'block';
  if (/^[0-9]/.test(name)) name = `block${name}`;
  return name;
}

/**
 * Gives each label a unique safe name, in order. `taken` holds names already used (reserved
 * names plus earlier blocks) and is updated.
 */
export function uniqueName(label: string, taken: Set<string>): string {
  const base = toIdentifier(label);
  let name = base;
  let n = 1;
  while (taken.has(name)) {
    name = `${base}${n}`;
    n += 1;
  }
  taken.add(name);
  return name;
}
