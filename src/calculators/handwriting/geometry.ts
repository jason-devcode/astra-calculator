/** Triángulos y ángulos: sus puntas, lo que miden y las letras que llevan. */
import type { Stroke } from './ink';

export const MARKS = ['none', 'letters', 'degrees'] as const;
export interface Corners {
  readonly kind: 'triangle' | 'angle';
  /** Las tres puntas; en un ángulo, la primera es el vértice. */
  readonly points: readonly number[];
  readonly size: number;
  /** Qué se escribe en cada ángulo. */
  readonly marks: (typeof MARKS)[number];
  readonly letters: readonly string[];
}
/** Un rótulo, centrado en su sitio. */
export interface Label { readonly text: string; readonly x: number; readonly y: number; readonly size: number; readonly slanted?: boolean }

export const LETTER = 12;
/** Radio del arco y alto del rótulo, en grosores de línea. */
const ARC = 9, TALL = 5.5;
const TURN = 180 / Math.PI;

interface Opening { readonly x: number; readonly y: number; readonly from: number; /** Con signo: hacia qué lado se abre. */ readonly sweep: number; readonly radius: number }
/** Cada ángulo por dentro, entre 0 y 180 grados. */
function openingsOf({ kind, points, size }: Corners): Opening[] {
  const at = (i: number): [number, number] => [points[(i % 3) * 2]!, points[(i % 3) * 2 + 1]!];
  return (kind === 'triangle' ? [0, 1, 2] : [0]).map((i) => {
    const [x, y] = at(i), [ax, ay] = at(i + 1), [bx, by] = at(i + 2), from = Math.atan2(ay - y, ax - x), to = Math.atan2(by - y, bx - x);
    const sweep = Math.atan2(Math.sin(to - from), Math.cos(to - from));
    return { x, y, from, sweep, radius: Math.min(size * ARC, Math.min(Math.hypot(ax - x, ay - y), Math.hypot(bx - x, by - y)) * 0.4) };
  });
}
export const degreesOf = (figure: Corners): number[] => openingsOf(figure).map(({ sweep }) => Math.abs(sweep) * TURN);

export const sidesOf = ({ kind, points: [ax, ay, bx, by, cx, cy] }: Corners): Stroke => (kind === 'triangle' ? [ax!, ay!, bx!, by!, cx!, cy!, ax!, ay!] : [bx!, by!, ax!, ay!, cx!, cy!]);
/** Los arcos; en un ángulo recto, el cuadradito. */
export function arcsOf(figure: Corners): Stroke[] {
  if (figure.marks === 'none') return [];
  return openingsOf(figure).map(({ x, y, from, sweep, radius }) => {
    const point = (angle: number, far: number): [number, number] => [x + Math.cos(angle) * far, y + Math.sin(angle) * far];
    if (Math.abs(Math.abs(sweep) * TURN - 90) < 0.25) return [...point(from, radius * 0.7), ...point(from + sweep / 2, radius * 0.7 * Math.SQRT2), ...point(from + sweep, radius * 0.7)];
    return Array.from({ length: 17 }, (_, i) => point(from + (sweep * i) / 16, radius)).flat();
  });
}
export function lettersOf(figure: Corners): Label[] {
  const { marks, letters, size } = figure;
  if (marks === 'none') return [];
  return openingsOf(figure).flatMap(({ x, y, from, sweep, radius }, i) => {
    const text = marks === 'letters' ? letters[i] ?? '' : `${Math.round(Math.abs(sweep) * TURN)}°`, tall = size * TALL, far = radius + tall * (marks === 'letters' ? 0.7 : 0.95), middle = from + sweep / 2;
    return text ? [{ text, x: x + Math.cos(middle) * far, y: y + Math.sin(middle) * far, size: tall, slanted: marks === 'letters' }] : [];
  });
}

/** Grados enteros, y los múltiplos de 15 atraen un poco: un ángulo recto es recto. */
const neatly = (degrees: number): number => { const round = Math.round(degrees / 15) * 15; return Math.abs(degrees - round) < 2.5 ? round : Math.round(degrees); };
/** Lleva un lado del ángulo a donde el otro y él forman grados enteros. */
export function squared(points: readonly number[], moved: 1 | 2): number[] {
  const [x, y] = points as [number, number], other = moved === 1 ? 2 : 1, base = Math.atan2(points[other * 2 + 1]! - y, points[other * 2]! - x);
  const dx = points[moved * 2]! - x, dy = points[moved * 2 + 1]! - y, far = Math.hypot(dx, dy), turn = Math.atan2(dy, dx) - base;
  const angle = base + neatly(Math.atan2(Math.sin(turn), Math.cos(turn)) * TURN) / TURN, now = [...points];
  now[moved * 2] = x + Math.cos(angle) * far;
  now[moved * 2 + 1] = y + Math.sin(angle) * far;
  return now;
}
export function cornered(kind: Corners['kind'], [ax, ay]: readonly [number, number], [bx, by]: readonly [number, number], size: number): Corners {
  if (kind === 'triangle') return { kind, points: [(ax + bx) / 2, Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by), Math.min(ax, bx), Math.max(ay, by)], size, marks: 'none', letters: ['α', 'β', 'γ'] };
  return { kind, points: squared([ax, ay, ax + Math.hypot(bx - ax, by - ay), ay, bx, by], 2), size, marks: 'letters', letters: ['θ'] };
}
