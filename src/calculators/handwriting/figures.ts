/** Texto y figuras para acompañar a las fórmulas. No son trazos: el lector no los ve ni cuentan para separar expresiones. */
import { arcsOf, cornered, LETTER, lettersOf, MARKS, sidesOf, squared, type Corners, type Label } from './geometry';
import { frameOf, keysOf, type Frame, type Stroke } from './ink';
import { arrowOf, axesOf, DIVISIONS, gridOf, NAMED, nameOfVector, namesOf, planeOf, ticksOf, type Plane, type Vector } from './plane';
import { tidy } from './tidy';
import { changeStroke, changeX, changeY, growth, type Change } from './transform';

const PLAIN = ['arrow', 'line', 'box', 'ellipse', 'diamond', 'bubble'] as const;
export const SHAPES = [...PLAIN, 'triangle', 'angle', 'plane', 'vector'] as const;
export type Shape = (typeof SHAPES)[number];
/** Las que tienen opciones: recién dibujadas, se seleccionan para enseñarlas. */
export const hasOptions = (kind: Figure['kind']): boolean => kind === 'triangle' || kind === 'angle' || kind === 'plane' || kind === 'vector';
interface Place { readonly x: number; readonly y: number; /** Hasta dónde llega desde ahí; en una flecha pueden ser negativos. */ readonly width: number; readonly height: number; /** Grosor de la línea, o alto de la letra. */ readonly size: number }
/** Un trazo de dibujo: como los de escribir, pero el lector no lo ve. */
export interface Free { readonly kind: 'free'; readonly points: Stroke; readonly size: number; readonly force?: readonly number[] }
export type Text = Place & { readonly kind: 'text'; readonly text: string };
export type Figure = (Place & { readonly kind: (typeof PLAIN)[number] }) | Text | Free | Corners | Plane | Vector;

export const FIGURES = 2000, TEXT = 2000;
/** Alto de cada renglón, en alturas de letra. */
export const LEADING = 1.3;

const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, count: number): number[] =>
  Array.from({ length: count + 1 }, (_, i) => { const angle = from + ((to - from) * i) / count; return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)]; }).flat();

/** Las líneas con las que se dibuja. Un texto no tiene. */
export function linesOfFigure(figure: Figure): Stroke[] {
  if ('points' in figure) return [figure.kind === 'free' ? figure.points : sidesOf(figure)];
  if (figure.kind === 'plane') return axesOf(figure);
  if (figure.kind === 'vector') return arrowOf(figure.x, figure.y, figure.x + figure.width, figure.y + figure.height, figure.size);
  const { kind, x, y, width, height, size } = figure, right = x + width, bottom = y + height;
  switch (kind) {
    case 'text': return [];
    case 'line': return [[x, y, right, bottom]];
    case 'arrow': {
      const angle = Math.atan2(height, width), head = Math.min(size * 3 + 8, Math.hypot(width, height) * 0.5), side = (turn: number): number[] => [right - head * Math.cos(angle + turn), bottom - head * Math.sin(angle + turn)];
      return [[x, y, right, bottom], [...side(0.5), right, bottom, ...side(-0.5)]];
    }
    case 'ellipse': return [arc(x + width / 2, y + height / 2, width / 2, height / 2, 0, 2 * Math.PI, 64)];
    case 'diamond': return [[x + width / 2, y, right, y + height / 2, x + width / 2, bottom, x, y + height / 2, x + width / 2, y]];
    case 'box': case 'bubble': {
      // El pico del globo ocupa la quinta parte de abajo.
      const base = kind === 'bubble' ? y + height * 0.8 : bottom, r = Math.min(width, base - y) * 0.15, quarter = Math.PI / 2;
      const tail = kind === 'bubble' ? [x + width * 0.42, base, x + width * 0.2, bottom, x + width * 0.24, base] : [];
      return [[x + r, y, ...arc(right - r, y + r, r, r, -quarter, 0, 8), ...arc(right - r, base - r, r, r, 0, quarter, 8), ...tail, ...arc(x + r, base - r, r, r, quarter, 2 * quarter, 8), ...arc(x + r, y + r, r, r, 2 * quarter, 3 * quarter, 8)]];
    }
  }
}

/** Las líneas finas y los rótulos que la acompañan. Un vector mira en qué plano está. */
export function detailsOf(figure: Figure, planes: readonly Plane[]): { thin: Stroke[]; faint: Stroke[]; labels: Label[] } {
  switch (figure.kind) {
    case 'triangle': case 'angle': return { thin: arcsOf(figure), faint: [], labels: lettersOf(figure) };
    case 'plane': return { thin: ticksOf(figure), faint: gridOf(figure), labels: namesOf(figure) };
    case 'vector': { const { labels, mark } = nameOfVector(figure, planes); return { thin: mark, faint: [], labels }; }
    default: return { thin: [], faint: [], labels: [] };
  }
}
export const planesOf = (figures: readonly Figure[]): Plane[] => figures.filter((figure): figure is Plane => figure.kind === 'plane');

export function frameOfFigure(figure: Figure): Frame {
  return figure.kind === 'text' || figure.kind === 'plane' ? { left: figure.x, top: figure.y, right: figure.x + figure.width, bottom: figure.y + figure.height } : frameOf(linesOfFigure(figure));
}

/** La figura que se arrastra de un punto a otro. Solo a flechas y líneas les importa el sentido. */
export function drawn(kind: Shape, from: readonly [number, number], to: readonly [number, number], size: number): Exclude<Figure, Free> {
  const [ax, ay] = from, [bx, by] = to;
  if (kind === 'triangle' || kind === 'angle') return cornered(kind, from, to, size);
  if (kind === 'vector') return { kind, x: ax, y: ay, width: bx - ax, height: by - ay, size, name: 'v', parts: false };
  if (kind === 'plane') return planeOf({ x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(bx - ax), height: Math.abs(by - ay), size });
  if (kind === 'arrow' || kind === 'line') return { kind, x: ax, y: ay, width: bx - ax, height: by - ay, size };
  return { kind, x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(bx - ax), height: Math.abs(by - ay), size };
}
/** Lo trazado en modo dibujo, con el mismo cuidado que al escribir. `pixel` es lo que mide en el papel uno de la pantalla. */
export function freehand(stroke: Stroke, force: readonly number[] | undefined, size: number, neat: boolean, pixel: number): Free {
  const clean = neat ? tidy(stroke, force, pixel) : { stroke, force }, keys = keysOf(clean.stroke, 0.2 * pixel);
  return { kind: 'free', size, points: keys.flatMap((i) => [clean.stroke[i * 2]!, clean.stroke[i * 2 + 1]!]), ...(clean.force && { force: keys.map((i) => clean.force![i]!) }) };
}

/** La misma figura, movida o con otro tamaño. */
export function changeFigure(figure: Figure, change: Change): Figure {
  if ('points' in figure) return { ...figure, points: changeStroke(change, figure.points), size: figure.size * growth(change) };
  return { ...figure, x: changeX(change, figure.x), y: changeY(change, figure.y), width: figure.width * change.wide, height: figure.height * change.high, size: figure.size * growth(change) };
}
/** Las puntas que se pueden mover por separado: x0, y0, x1, y1… */
export const pointsOfFigure = (figure: Figure): number[] => (figure.kind === 'triangle' || figure.kind === 'angle' ? [...figure.points] : figure.kind === 'arrow' || figure.kind === 'line' || figure.kind === 'vector' ? [figure.x, figure.y, figure.x + figure.width, figure.y + figure.height] : []);
/** Con una de sus puntas en otro sitio. */
export function withPoint(figure: Figure, at: number, x: number, y: number): Figure {
  if ('points' in figure) {
    const points = figure.points.map((value, i) => (i === at * 2 ? x : i === at * 2 + 1 ? y : value));
    return { ...figure, points: figure.kind === 'angle' && at > 0 ? squared(points, at as 1 | 2) : points };
  }
  if (at === 0) return { ...figure, x, y, width: figure.x + figure.width - x, height: figure.y + figure.height - y };
  return { ...figure, width: x - figure.x, height: y - figure.y };
}

/** Si un punto la toca: su línea, o cualquier parte de un texto. */
export function touchesFigure(figure: Figure, x: number, y: number, reach: number, touched: (strokes: readonly Stroke[], x: number, y: number, reach: number) => readonly number[]): boolean {
  // De un plano se tocan los ejes: dentro hay sitio para otras cosas.
  if (figure.kind !== 'text') return touched(linesOfFigure(figure), x, y, reach + figure.size / 2).length > 0;
  const { left, top, right, bottom } = frameOfFigure(figure);
  return x > left - reach && x < right + reach && y > top - reach && y < bottom + reach;
}

const isNumber = (raw: unknown): raw is number => typeof raw === 'number' && Number.isFinite(raw) && Math.abs(raw) < 1e6;
const named = (raw: unknown, most: number): string => (typeof raw === 'string' ? raw.slice(0, most) : '');
const isPoints = (raw: unknown, least: number, most: number): raw is number[] => Array.isArray(raw) && raw.length % 2 === 0 && raw.length >= least && raw.length <= most && raw.every(isNumber);
export function readFigure(raw: unknown): Figure[] {
  const { kind, x, y, width, height, size, text, points, force } = (raw ?? {}) as Record<string, unknown>;
  if (kind === 'free') {
    if (!isNumber(size) || size <= 0 || !isPoints(points, 2, 4000)) return [];
    const pressed = Array.isArray(force) && force.length === points.length / 2 && force.every((value) => isNumber(value) && value >= 0 && value <= 1);
    return [{ kind, points, size, ...(pressed && { force: force as number[] }) }];
  }
  if (kind === 'triangle' || kind === 'angle') {
    const { marks, letters } = raw as Record<string, unknown>, count = kind === 'triangle' ? 3 : 1;
    if (!isNumber(size) || size <= 0 || !isPoints(points, 6, 6)) return [];
    return [{ kind, points, size, marks: MARKS.find((name) => name === marks) ?? 'none', letters: Array.from({ length: count }, (_, i) => named((letters as unknown[] | undefined)?.[i], LETTER)) }];
  }
  if (![x, y, width, height, size].every(isNumber) || !((size as number) > 0)) return [];
  const place = { x, y, width, height, size } as Place;
  if (kind === 'plane') {
    const { across, up, names, grid, numbers, positive } = raw as Record<string, unknown>, count = (value: unknown): number => (Number.isInteger(value) ? Math.min(Math.max(value as number, 1), DIVISIONS) : 5), called = (names ?? []) as unknown[];
    return [{ ...planeOf(place), across: count(across), up: count(up), names: [named(called[0], NAMED), named(called[1], NAMED)], grid: grid !== false, numbers: numbers === true, positive: positive === true }];
  }
  if (kind === 'vector') return [{ ...place, kind, name: named((raw as Record<string, unknown>)['name'], NAMED), parts: (raw as Record<string, unknown>)['parts'] === true }];
  if (kind === 'text') return typeof text === 'string' && text.length > 0 && text.length <= TEXT ? [{ ...place, kind, text }] : [];
  const shape = PLAIN.find((name) => name === kind);
  return shape ? [{ ...place, kind: shape }] : [];
}

const hundredth = (value: number): number => Math.round(value * 100) / 100;
/** Para guardarla: con centésimas basta. */
export function plainFigure(figure: Figure): Figure {
  if ('points' in figure && figure.kind !== 'free') return { ...figure, points: figure.points.map(hundredth) };
  if (figure.kind === 'free') return { ...figure, points: figure.points.map(hundredth), ...(figure.force && { force: figure.force.map(hundredth) }) };
  return { ...figure, x: hundredth(figure.x), y: hundredth(figure.y), width: hundredth(figure.width), height: hundredth(figure.height) };
}
