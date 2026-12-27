/**
 * Editar una fila dentro de su fórmula. El texto sigue siendo el original, pero hay signos que la fórmula
 * no dibuja, como los paréntesis de una fracción: el cursor los salta, y borrar o seleccionar no los deja a medias.
 */
import type { Box } from '@/ui/math';

export interface Edit {
  readonly text: string;
  /** Selección; iguales si solo hay cursor. */
  readonly start: number;
  readonly end: number;
}

type Leaf = Extract<Box, { text: string }>;

const at = (text: string, caret: number): Edit => ({ text, start: caret, end: caret });
const cut = (text: string, from: number, to: number): string => text.slice(0, from) + text.slice(to);

const leaves = (box: Box): Leaf[] => ('parts' in box ? box.parts.flatMap(leaves) : [box]);
/** Se borra y se recorre de una vez: `sin`, `^-1` o `pi`, que se ve π. */
const isAtomic = (leaf: Leaf): boolean => leaf.kind === 'upright' || leaf.text.length !== leaf.to - leaf.from;

/** Sitios donde puede estar el cursor. Sin fórmula, todos. */
export function stops(text: string, box: Box | null): number[] {
  if (!box) return Array.from({ length: text.length + 1 }, (_, i) => i);
  const found = new Set<number>();
  const visit = (each: Box): void => {
    found.add(each.from).add(each.to);
    if ('parts' in each) each.parts.forEach(visit);
    else if (!isAtomic(each)) for (let i = each.from; i < each.to; i++) found.add(i);
  };
  visit(box);
  return [...found].sort((a, b) => a - b);
}

export const nearestStop = (text: string, box: Box | null, index: number): number =>
  stops(text, box).reduce((best, stop) => (Math.abs(stop - index) < Math.abs(best - index) ? stop : best));

/** Siguiente sitio del cursor hacia un lado. */
export function nextStop(text: string, box: Box | null, index: number, by: -1 | 1): number {
  const all = stops(text, box);
  return (by < 0 ? all.findLast((stop) => stop < index) : all.find((stop) => stop > index)) ?? index;
}

export function step({ text, start, end }: Edit, by: -1 | 1, box: Box | null): Edit {
  if (start !== end) return at(text, by < 0 ? start : end);
  return at(text, nextStop(text, box, start, by));
}

/** Amplía una selección para que no parta una fracción, una potencia, una raíz ni un paréntesis. */
export function wholeParts(box: Box | null, a: number, b: number): readonly [start: number, end: number] {
  const [start, end] = [Math.min(a, b), Math.max(a, b)];
  if (!box || start === end) return [start, end];
  const splits = (each: Box): boolean => 'parts' in each && (each.kind !== 'row' || /^[(|]$/.test((each.parts[0] as Leaf).text));
  const edge = (each: Box, index: number, side: 'from' | 'to'): number => {
    if (index <= each.from || index >= each.to || !('parts' in each)) return index;
    if (splits(each)) return each[side];
    const part = each.parts.find(({ from, to }) => index > from && index < to);
    return part ? edge(part, index, side) : index;
  };
  const visit = (each: Box): readonly [number, number] => {
    if (!('parts' in each)) return [start, end];
    const inner = each.parts.find(({ from, to }) => start >= from && end <= to);
    const isBracket = inner && splits(each) && each.kind === 'row' && (inner === each.parts[0] || inner === each.parts.at(-1));
    if (isBracket) return [each.from, each.to]; // un paréntesis suelto no se puede llevar
    if (inner) return visit(inner);
    // Dentro de un paréntesis, sin tocar sus signos, no hace falta llevárselo entero.
    const within = each.kind === 'row' && (!splits(each) || (start >= each.parts[0]!.to && end <= each.parts.at(-1)!.from));
    if (!within) return [each.from, each.to];
    const part = (index: number): Box | undefined => each.parts.find(({ from, to }) => index > from && index < to);
    const [first, last] = [part(start), part(end)];
    return [first ? edge(first, start, 'from') : start, last ? edge(last, end, 'to') : end];
  };
  return visit(box);
}

/** Si la fórmula dibuja ese carácter. Los espacios cuentan como dibujados: se borran como cualquier otro. */
const isDrawn = (text: string, all: readonly Leaf[], index: number): boolean =>
  /\s/.test(text[index]!) || all.some(({ from, to }) => index >= from && index < to);

/** La fracción o potencia que acaba justo en el cursor, si este está fuera de ella. */
function endingAt(box: Box, index: number): Box | null {
  if (!('parts' in box)) return null;
  if (box.to === index && (box.kind === 'fraction' || box.kind === 'power')) return box;
  for (const part of box.parts) {
    const found = endingAt(part, index);
    if (found) return found;
  }
  return null;
}

/** Escribe `insert`. Una `_` marca dónde queda el cursor, o lo seleccionado: `sin(_)`. */
export function type({ text, start, end }: Edit, insert: string, box: Box | null): Edit {
  const [before = '', after] = insert.split('_');
  const inside = text.slice(start, end);
  if (after === undefined) {
    if (insert === ')') {
      if (text[end] === ')') return at(text, end + 1); // salir del paréntesis, no repetirlo
      const open = (part: string): number => part.split('(').length - part.split(')').length;
      if (open(text) <= 0 || open(text.slice(0, end)) <= 0) return at(text, end); // no cierra nada
    }
    return at(text.slice(0, start) + insert + text.slice(end), start + insert.length);
  }
  if (/^[/^]/.test(insert)) {
    // Lo seleccionado pasa a ser el numerador o la base; y una fracción recién acabada, también entera.
    const whole = !inside && insert[0] === '^' && box && start > 0 && !isDrawn(text, leaves(box), start - 1) ? endingAt(box, start) : null;
    const from = whole?.from ?? start;
    if (inside || whole) {
      const base = `(${text.slice(from, end)})${before}`;
      return at(text.slice(0, from) + base + after + text.slice(end), from + base.length);
    }
  }
  const caret = start + before.length;
  return at(text.slice(0, start) + before + inside + after + text.slice(end), inside ? caret + inside.length + after.length : caret);
}

const isHole = (box: Box, index: number): boolean =>
  'parts' in box && ((box.kind === 'hole' && box.from === index) || box.parts.some((part) => isHole(part, index)));

/** Cierre que corresponde al paréntesis abierto en `open`; −1 si aún no está escrito. */
function closing(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    if (text[i] === ')' && --depth === 0) return i;
  }
  return -1;
}

export function erase(edit: Edit, box: Box | null): Edit {
  const { text, start, end } = edit;
  if (start !== end) return at(cut(text, start, end), start);
  if (box && text[start] === '/' && isHole(box, start)) return at(cut(text, start, start + 1), start); // numerador vacío
  if (start === 0) return edit;
  if (!box) return at(cut(text, start - 1, start), start - 1);
  const all = leaves(box);
  const previous = text[start - 1]!;

  /** Dónde empieza lo que va justo antes de `index` y se borra con ello: `sin`, `√`, `^` o `/`. */
  function opener(index: number): number {
    const power = all.find((leaf) => leaf.to === index && /[\^²³]/.test(text[leaf.from]!)); // el de `sin^2(x)`
    const name = all.find((leaf) => leaf.kind === 'upright' && leaf.to === (power?.from ?? index));
    if (name) return name.from;
    let from = index;
    while (from > 0 && !/[()|]/.test(text[from - 1]!) && !isDrawn(text, all, from - 1)) from--;
    return from;
  }

  const pair = text.slice(start - 1, start + 1);
  if (pair === '()' || pair === '||') {
    const from = opener(start - 1);
    const over = text[start + 1] === '/' && !isDrawn(text, all, start - 1) ? 1 : 0; // era un numerador
    return at(cut(text, from, start + 1 + over), from);
  }
  const unpaired = previous === '|' && text.split('|').length % 2 === 0;
  if (previous === ')' || (previous === '|' && !unpaired)) return step(edit, -1, box); // entra: borrar solo el cierre no se vería
  if (previous === '(') {
    const from = opener(start - 1);
    if (isDrawn(text, all, start - 1)) {
      const close = closing(text, start - 1);
      return at(cut(close < 0 ? text : cut(text, close, close + 1), from, start), from); // quita la envoltura, no lo de dentro
    }
    return from < start - 1 ? at(cut(text, from, start - 1), from) : step(edit, -1, box);
  }
  const whole = all.find((leaf) => leaf.to === start && leaf.from < start && isAtomic(leaf));
  const from = whole?.from ?? (isDrawn(text, all, start - 1) ? start - 1 : opener(start));
  return at(cut(text, from, start), from);
}
