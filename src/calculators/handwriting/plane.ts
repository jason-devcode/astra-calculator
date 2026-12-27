/** Planos cartesianos y los vectores que se dibujan en ellos. */
import type { Label } from './geometry';
import type { Stroke } from './ink';

interface Place { readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly size: number }
export interface Plane extends Place {
  readonly kind: 'plane';
  /** Divisiones a cada lado del origen. */
  readonly across: number;
  readonly up: number;
  readonly names: readonly [string, string];
  readonly grid: boolean;
  readonly numbers: boolean;
  /** Solo la parte positiva: el origen va en la esquina de abajo. */
  readonly positive: boolean;
}
export interface Vector extends Place { readonly kind: 'vector'; readonly name: string; /** Si enseña sus componentes, cuando está sobre un plano. */ readonly parts: boolean }

export const DIVISIONS = 20, NAMED = 12;
export const planeOf = (place: Place): Plane => ({ kind: 'plane', ...place, across: 5, up: 5, names: ['x', 'y'], grid: true, numbers: false, positive: false });

/** Lo que mide una división, y dónde está el origen. */
function scaleOf({ x, y, width, height, across, up, positive }: Plane): { ox: number; oy: number; ux: number; uy: number } {
  const sides = positive ? 1 : 2;
  return { ox: positive ? x : x + width / 2, oy: positive ? y + height : y + height / 2, ux: width / (across * sides), uy: height / (up * sides) };
}
/** De un punto del papel a sus coordenadas en el plano, y al revés. */
export function inPlane(plane: Plane, x: number, y: number): [number, number] { const { ox, oy, ux, uy } = scaleOf(plane); return [(x - ox) / ux, (oy - y) / uy]; }
export function onPaper(plane: Plane, u: number, v: number): [number, number] { const { ox, oy, ux, uy } = scaleOf(plane); return [ox + u * ux, oy - v * uy]; }

const holds = ({ x, y, width, height }: Plane, px: number, py: number): boolean => { const air = Math.max(width, height) * 0.02; return px >= x - air && px <= x + width + air && py >= y - air && py <= y + height + air; };
/** El plano en el que está un vector entero, si está en alguno. */
export const planeUnder = (planes: readonly Plane[], { x, y, width, height }: Vector): Plane | undefined => planes.findLast((plane) => holds(plane, x, y) && holds(plane, x + width, y + height));
/** En un plano, los puntos van a las medias divisiones. */
export function snapped(planes: readonly Plane[], x: number, y: number): [number, number] {
  const plane = planes.findLast((each) => holds(each, x, y));
  if (!plane) return [x, y];
  const [u, v] = inPlane(plane, x, y).map((value) => Math.round(value * 2) / 2) as [number, number];
  return onPaper(plane, u, v);
}
/** El mismo vector, en las mismas coordenadas, cuando su plano ha cambiado. */
export function carriedBy(before: Plane, after: Plane, vector: Vector): Vector {
  const [x, y] = onPaper(after, ...inPlane(before, vector.x, vector.y)), [ex, ey] = onPaper(after, ...inPlane(before, vector.x + vector.width, vector.y + vector.height));
  return { ...vector, x, y, width: ex - x, height: ey - y };
}

const steps = (count: number, positive: boolean): number[] => Array.from({ length: positive ? count : 2 * count }, (_, i) => (positive ? i + 1 : i < count ? i - count : i - count + 1));
export const arrowOf = (x: number, y: number, ex: number, ey: number, size: number): Stroke[] => {
  const angle = Math.atan2(ey - y, ex - x), head = Math.min(size * 3 + 8 * Math.min(size, 1), Math.hypot(ex - x, ey - y) * 0.5), side = (turn: number): number[] => [ex - head * Math.cos(angle + turn), ey - head * Math.sin(angle + turn)];
  return [[x, y, ex, ey], [...side(0.45), ex, ey, ...side(-0.45)]];
};
export function axesOf(plane: Plane): Stroke[] {
  const { x, y, width, height, size } = plane, { ox, oy } = scaleOf(plane);
  return [...arrowOf(x, oy, x + width, oy, size), ...arrowOf(ox, y + height, ox, y, size)];
}
/** Las rayitas de cada división. */
export function ticksOf(plane: Plane): Stroke[] {
  const { across, up, positive, size } = plane, { ox, oy } = scaleOf(plane), half = size * 1.4;
  return [
    ...steps(across, positive).map((u) => onPaper(plane, u, 0)[0]).map((x) => [x, oy - half, x, oy + half]),
    ...steps(up, positive).map((v) => onPaper(plane, 0, v)[1]).map((y) => [ox - half, y, ox + half, y]),
  ];
}
export function gridOf(plane: Plane): Stroke[] {
  if (!plane.grid) return [];
  const { x, y, width, height, across, up, positive } = plane;
  return [...steps(across, positive).map((u) => onPaper(plane, u, 0)[0]).map((at) => [at, y, at, y + height]), ...steps(up, positive).map((v) => onPaper(plane, 0, v)[1]).map((at) => [x, at, x + width, at])];
}
export function namesOf(plane: Plane): Label[] {
  const { x, y, width, across, up, positive, names, numbers, size } = plane, { ox, oy, ux, uy } = scaleOf(plane), tall = size * 6;
  const small = Math.min(size * 4, ux * 0.7, uy * 0.7);
  return [
    ...(names[0] ? [{ text: names[0], x: x + width + tall * (0.3 + 0.3 * names[0].length), y: oy, size: tall, slanted: true }] : []),
    ...(names[1] ? [{ text: names[1], x: ox, y: y - tall * 0.9, size: tall, slanted: true }] : []),
    ...(numbers ? [
      // Las puntas de los ejes llevan su nombre: el último número sobra.
      ...steps(across, positive).slice(0, -1).map((u) => ({ text: String(u), x: onPaper(plane, u, 0)[0], y: oy + size * 1.6 + small * 0.7, size: small })),
      ...steps(up, positive).slice(0, -1).map((v) => ({ text: String(v), x: ox - size * 1.8 - small * 0.6, y: onPaper(plane, 0, v)[1], size: small })),
    ] : []),
  ];
}

const shown = (value: number): string => String(Math.round(value * 100) / 100 + 0);
/** El nombre de un vector con su flechita, a un lado, y sus componentes si las enseña. */
export function nameOfVector(vector: Vector, planes: readonly Plane[]): { labels: Label[]; mark: Stroke[] } {
  const { x, y, width, height, size, name, parts } = vector, tall = size * 6, far = Math.hypot(width, height) || 1;
  // Siempre por encima de la línea, para que no la tape.
  const side = width < 0 || (width === 0 && height > 0) ? -1 : 1, mx = x + width / 2 + (side * height / far) * tall * 0.9, my = y + height / 2 - (side * width / far) * tall * 0.9;
  const half = Math.max(name.length * 0.3, 0.35) * tall, plane = parts ? planeUnder(planes, vector) : undefined;
  const labels: Label[] = name ? [{ text: name, x: mx, y: my, size: tall, slanted: true }] : [];
  if (plane) {
    const [ax, ay] = inPlane(plane, x, y), [bx, by] = inPlane(plane, x + width, y + height);
    labels.push({ text: `(${shown(bx - ax)}, ${shown(by - ay)})`, x: x + width + (width < 0 ? -1 : 1) * tall * 1.3, y: y + height - (height > 0 ? -1 : 1) * tall * 0.5, size: tall * 0.75 });
  }
  return { labels, mark: name ? arrowOf(mx - half, my - tall * 0.55, mx + half, my - tall * 0.55, size * 0.35) : [] };
}
