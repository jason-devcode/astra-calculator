/** Mover y cambiar de tamaño lo seleccionado: se amplía alrededor de un punto fijo y luego se desplaza. */
import type { Frame, Stroke } from './ink';

export interface Change { readonly x: number; readonly y: number; readonly wide: number; readonly high: number; readonly dx: number; readonly dy: number }
export const still: Change = { x: 0, y: 0, wide: 1, high: 1, dx: 0, dy: 0 };
export const shifted = (dx: number, dy: number): Change => ({ ...still, dx, dy });

export const changeX = ({ x, wide, dx }: Change, value: number): number => x + (value - x) * wide + dx;
export const changeY = ({ y, high, dy }: Change, value: number): number => y + (value - y) * high + dy;
export const changeStroke = (change: Change, stroke: Stroke): number[] => stroke.map((value, i) => (i % 2 ? changeY(change, value) : changeX(change, value)));
/** Cuánto crece el grosor: solo cuando todo crece por igual. */
export const growth = ({ wide, high }: Change): number => (wide === high ? wide : 1);

/** Cuánto se puede encoger y ampliar de una vez. */
const LEAST = 0.05, MOST = 20;
const limit = (value: number): number => Math.min(Math.max(value, LEAST), MOST);

/** Las esquinas, en el orden de las agujas del reloj desde arriba a la izquierda. */
export const cornersOf = ({ left, top, right, bottom }: Frame): readonly (readonly [number, number])[] => [[left, top], [right, top], [right, bottom], [left, bottom]];

/** Lo que cambia al arrastrar una esquina: la contraria no se mueve. Con `free`, cada lado va por su cuenta; si no, conserva la forma. */
export function resized(frame: Frame, corner: number, dx: number, dy: number, free: boolean): Change {
  const corners = cornersOf(frame), [cx, cy] = corners[corner]!, [x, y] = corners[(corner + 2) % 4]!, width = cx - x, height = cy - y;
  if (free) return { x, y, wide: width ? limit((width + dx) / width) : 1, high: height ? limit((height + dy) / height) : 1, dx: 0, dy: 0 };
  const length = width * width + height * height, scale = length ? limit(1 + (dx * width + dy * height) / length) : 1;
  return { x, y, wide: scale, high: scale, dx: 0, dy: 0 };
}
