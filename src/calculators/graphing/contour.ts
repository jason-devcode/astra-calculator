import type { Formula } from './formula';
import { toWorld, type Size, type Window } from './window';

/** Lado de cada celda, en píxeles. */
const CELL = 6;

/**
 * Curva donde `f(x, y)` vale cero (marching squares), en segmentos para `Surface.polyline`.
 * Solo ve cambios de signo: `(x − y)² = 0`, que nunca es negativa, no se dibuja.
 */
export function contour(f: Formula, window: Window, size: Size): Float32Array {
  const columns = Math.ceil(size.width / CELL) + 1;
  const rows = Math.ceil(size.height / CELL) + 1;
  const { x: left, y: top } = toWorld(window, size, 0, 0);
  const value = (px: number, py: number): number => f(left + px * window.unit, top - py * window.unit);
  const grid = new Float64Array((columns + 1) * (rows + 1));
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) grid[j * (columns + 1) + i] = value(i * CELL, j * CELL);

  /** Punto de cruce en un lado de la celda, o null si el signo cambia pasando por infinito. */
  function cross(x0: number, y0: number, a: number, x1: number, y1: number, b: number): [number, number] | null {
    const limit = Math.max(Math.abs(a), Math.abs(b));
    let low = 0, high = 1, at = 0.5, v = 0;
    for (let n = 0; n < 24; n++) {
      at = (low + high) / 2;
      v = value(x0 + (x1 - x0) * at, y0 + (y1 - y0) * at);
      if (v >= 0 === a >= 0) low = at;
      else high = at;
    }
    return Math.abs(v) < limit / 100 ? [x0 + (x1 - x0) * at, y0 + (y1 - y0) * at] : null;
  }

  const points: number[] = [];
  const join = (a: [number, number] | null, b: [number, number] | null): void => {
    if (a && b) points.push(...a, ...b, NaN, NaN);
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const at = j * (columns + 1) + i;
      const a = grid[at]!, b = grid[at + 1]!, c = grid[at + columns + 2]!, d = grid[at + columns + 1]!;
      const code = +(a >= 0) | (+(b >= 0) << 1) | (+(c >= 0) << 2) | (+(d >= 0) << 3);
      if (code === 0 || code === 15 || !Number.isFinite(a + b + c + d)) continue;
      const x0 = i * CELL, y0 = j * CELL, x1 = x0 + CELL, y1 = y0 + CELL;
      const up = a >= 0 !== b >= 0 ? cross(x0, y0, a, x1, y0, b) : null;
      const right = b >= 0 !== c >= 0 ? cross(x1, y0, b, x1, y1, c) : null;
      const down = d >= 0 !== c >= 0 ? cross(x0, y1, d, x1, y1, c) : null;
      const side = a >= 0 !== d >= 0 ? cross(x0, y0, a, x0, y1, d) : null;
      if (code === 5 || code === 10) {
        // Dos trazos en la misma celda: el centro dice qué esquinas van juntas.
        const together = value(x0 + CELL / 2, y0 + CELL / 2) >= 0 === a >= 0;
        join(up, together ? right : side);
        join(down, together ? side : right);
      } else {
        const [first = null, second = null] = [up, right, down, side].filter((point) => point !== null);
        join(first, second);
      }
    }
  }
  return new Float32Array(points);
}
