/**
 * Qué trazos forman una misma expresión. Cada trazo tiene una caja, y a su alrededor otra que atrae: alcanza más hacia los lados,
 * por donde se sigue escribiendo, que hacia arriba y abajo. Dos trazos van juntos si están al alcance, directamente o a través de otros.
 */
import { frameOf, heightOf, joined, widthOf, type Frame, type Stroke } from './ink';

/** Alcance hacia los lados y en vertical, en alturas de letra. */
const ASIDE = 1.7, ABOVE = 0.6;
/** Una raya larga atrae más lo que tiene justo encima y debajo: suele ser una fracción. */
const BAR = 1.1;
/** Un trazo suelto no es una expresión: busca compañía hasta esta distancia. */
const FEW = 1, STRAY = 2;
/** Vecinos con los que se estima lo que mide una letra allí. */
const AROUND = 7;

const gap = (a0: number, a1: number, b0: number, b1: number): number => Math.max(b0 - a1, a0 - b1, 0);
const isLine = (frame: Frame, letter: number): boolean => widthOf(frame) > letter * 0.8 && heightOf(frame) < widthOf(frame) * 0.2;

/** La altura de letra alrededor de cada trazo: la de los que tiene cerca, sin contar puntos ni rayas. */
function lettersOf(frames: readonly Frame[]): number[] {
  const sizes = frames.map((frame) => Math.max(heightOf(frame), Math.min(widthOf(frame), heightOf(frame) * 2)));
  const largest = frames.reduce((most, frame) => Math.max(most, widthOf(frame), heightOf(frame)), 1);
  return frames.map((frame) => {
    // Los más cercanos, sin ordenarlos todos: puede haber miles.
    const places: number[] = [], near: number[] = [];
    for (let i = 0; i < frames.length; i++) {
      const other = frames[i]!, far = Math.hypot(gap(frame.left, frame.right, other.left, other.right), gap(frame.top, frame.bottom, other.top, other.bottom));
      if (places.length === AROUND && far >= places.at(-1)!) continue;
      const found = places.findIndex((place) => place > far), at = found < 0 ? places.length : found;
      places.splice(at, 0, far);
      near.splice(at, 0, sizes[i]!);
      if (places.length > AROUND) { places.pop(); near.pop(); }
    }
    near.sort((a, b) => a - b);
    const tall = near.filter((size) => size > near.at(-1)! * 0.3);
    return tall[tall.length >> 1] || largest / 2;
  });
}

/**
 * Los trazos de cada expresión, por su número, en el orden en que se escribieron. `bonds` son las que ha formado el usuario:
 * no se parten ni se juntan entre sí, pero lo que se escriba al lado se les une, salvo a las cerradas.
 */
export function groupsOf(strokes: readonly Stroke[], bonds: readonly (readonly number[])[] = [], closed: (bond: readonly number[]) => boolean = () => false): number[][] {
  if (!strokes.length) return [];
  const frames = strokes.map((stroke) => frameOf([stroke])), letters = lettersOf(frames);
  /** Lo lejos que están dos trazos: hasta 1 se atraen. */
  function far(i: number, j: number): number {
    const a = frames[i]!, b = frames[j]!, letter = Math.min(letters[i]!, letters[j]!);
    const dx = gap(a.left, a.right, b.left, b.right) / letter, dy = gap(a.top, a.bottom, b.top, b.bottom) / letter;
    const under = dx === 0 && (isLine(a, letter) || isLine(b, letter));
    return Math.hypot(dx / ASIDE, dy / (under ? BAR : ABOVE));
  }
  const parent = strokes.map((_, i) => i);
  const root = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!; return i; };
  /** La que formó el usuario, si ese grupo es una. */
  const bond = new Map<number, number>();
  bonds.forEach(([first, ...rest], name) => {
    if (first === undefined) return;
    for (const i of rest) parent[root(i)] = root(first);
    bond.set(root(first), name);
  });
  const shut = new Set<number | undefined>(bonds.flatMap((each, name) => (closed(each) ? [name] : [])));
  function join(i: number, j: number): boolean {
    const a = root(i), b = root(j), left = bond.get(a), right = bond.get(b);
    if (a === b || (left !== undefined && right !== undefined) || shut.has(left) || shut.has(right)) return false;
    parent[a] = b;
    if (left !== undefined) bond.set(b, left);
    return true;
  }
  const loose: [number, number, number][] = [];
  for (let i = 0; i < strokes.length; i++) {
    for (let j = 0; j < i; j++) {
      const distance = far(i, j);
      if (distance <= 1) join(i, j);
      else if (distance <= STRAY) loose.push([distance, i, j]);
    }
  }
  // Un trozo suelto, como un acento o un signo, se va con lo que tenga más cerca. Dos expresiones enteras no se juntan así.
  const count = new Map<number, number>();
  strokes.forEach((_, i) => count.set(root(i), (count.get(root(i)) ?? 0) + 1));
  for (const [, i, j] of loose.sort((a, b) => a[0] - b[0])) {
    const a = root(i), b = root(j);
    if (a === b || Math.min(count.get(a)!, count.get(b)!) > FEW) continue;
    if (join(i, j)) count.set(b, count.get(a)! + count.get(b)!);
  }
  const groups = new Map<number, number[]>();
  strokes.forEach((_, i) => { const key = root(i), group = groups.get(key); if (group) group.push(i); else groups.set(key, [i]); });
  return [...groups.values()];
}

/** Lo que mide una letra en una expresión. */
export function letterOf(strokes: readonly Stroke[], group: readonly number[]): number {
  const letters = lettersOf(group.map((i) => frameOf([strokes[i]!]))).sort((a, b) => a - b);
  return letters[letters.length >> 1] ?? 0;
}

/** La caja de unos trazos. */
export const boundsOf = (strokes: readonly Stroke[], group: readonly number[]): Frame => joined(group.map((i) => frameOf([strokes[i]!])));
