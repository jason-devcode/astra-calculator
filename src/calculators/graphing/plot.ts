import type { Formula } from './formula';
import { type Size, type Window } from './window';

/** Muestras por píxel de ancho. */
const DENSITY = 2;
/** Salto entre muestras vecinas, en píxeles, que obliga a mirar qué hay en medio. */
const STEEP = 6;
/** Particiones para distinguir un salto de una pendiente: deja el intervalo en unas billonésimas de píxel. */
const HALVINGS = 40;

/**
 * Puntos `[x0, y0, x1, y1, …]` en píxeles para `Surface.polyline`; un NaN corta el trazo.
 * Corta en las asíntotas y los escalones, y llega hasta el borde del dominio.
 */
export function sample(f: Formula, window: Window, { width, height }: Size): Float32Array {
  const points: number[] = [];
  const left = window.x - (width / 2) * window.unit;
  const value = (px: number): number => height / 2 - (f(left + px * window.unit, 0) - window.y) / window.unit;
  // Fuera de la pantalla basta con saber hacia qué lado: así los números caben en la tarjeta gráfica.
  const push = (px: number, py: number): void => void points.push(px, Math.max(-height, Math.min(2 * height, py)));
  const cut = (): void => void points.push(NaN, NaN);

  /** Con un extremo sin valor: avanza hasta el último punto que lo tiene. */
  function edge(inside: number, outside: number): number {
    for (let i = 0; i < HALVINGS; i++) {
      const middle = (inside + outside) / 2;
      if (Number.isFinite(value(middle))) inside = middle;
      else outside = middle;
    }
    return inside;
  }

  /** Persigue el tramo con más salto. En una función continua se reduce hasta desaparecer; en un corte, no. */
  function jump(x0: number, y0: number, x1: number, y1: number): [before: number, after: number] | null {
    const first = Math.abs(y1 - y0);
    for (let i = 0; i < HALVINGS; i++) {
      const middle = (x0 + x1) / 2;
      const y = value(middle);
      if (!Number.isFinite(y)) return [x0, x1];
      if (Math.abs(y - y0) > Math.abs(y1 - y)) [x1, y1] = [middle, y];
      else [x0, y0] = [middle, y];
      if (Math.abs(y1 - y0) < first / 1000) return null;
    }
    return Math.abs(y1 - y0) > first / 2 ? [x0, x1] : null;
  }

  let x0 = 0;
  let y0 = value(0);
  if (Number.isFinite(y0)) push(x0, y0);
  const last = Math.ceil(width * DENSITY);
  for (let i = 1; i <= last; i++) {
    const x1 = Math.min(width, i / DENSITY);
    const y1 = value(x1);
    const from = Number.isFinite(y0);
    const to = Number.isFinite(y1);
    if (from && to) {
      const outside = (y0 < 0 && y1 < 0) || (y0 > height && y1 > height);
      const gap = Math.abs(y1 - y0) > STEEP && !outside ? jump(x0, y0, x1, y1) : null;
      if (gap) {
        push(gap[0], value(gap[0]));
        cut();
        push(gap[1], value(gap[1]));
      }
      push(x1, y1);
    } else if (from) {
      const x = edge(x0, x1);
      push(x, value(x));
      cut();
    } else if (to) {
      const x = edge(x1, x0);
      push(x, value(x));
      push(x1, y1);
    }
    x0 = x1;
    y0 = y1;
  }
  return new Float32Array(points);
}
