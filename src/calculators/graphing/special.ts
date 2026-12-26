import type { Formula } from './formula';
import type { Point, Size, Window } from './window';

export interface Special extends Point {
  readonly kind: 'root' | 'minimum' | 'maximum' | 'intercept' | 'intersection';
  /** En `intersection`, cuál de las otras curvas. */
  readonly other?: number;
}

/** Con más de estos de un tipo, las marcas taparían la curva. */
const LIMIT = 40;

/** Dónde vale cero `g` dentro de `xs`, sin confundir asíntotas ni escalones con cruces. */
function zeros(g: (x: number) => number, xs: Float64Array): number[] {
  const found: number[] = [];
  let before = NaN;
  for (let i = 0; i < xs.length; i++) {
    const now = g(xs[i]!);
    if (now === 0) {
      if (before !== 0 && !Number.isNaN(before) && g(xs[i + 1] ?? xs[i]!) !== 0) found.push(xs[i]!);
    } else if (before * now < 0) {
      let low = xs[i - 1]!, high = xs[i]!;
      for (let n = 0; n < 60; n++) {
        const middle = (low + high) / 2;
        if (g(middle) * before > 0) low = middle;
        else high = middle;
      }
      if (Math.abs(g(high)) < 1e-6 * Math.max(Math.abs(before), Math.abs(now))) found.push(high);
    }
    before = now;
  }
  return found;
}

/** Raíces, extremos y cortes de `f` en el trozo que se ve. */
export function specialPoints(f: Formula, others: readonly (Formula | null)[], window: Window, { width }: Size): Special[] {
  const g = (x: number): number => f(x, 0);
  const left = window.x - (width / 2) * window.unit;
  const xs = Float64Array.from({ length: Math.ceil(width) + 1 }, (_, px) => left + px * window.unit);
  const ys = xs.map(g);

  const extremes: Special[] = [];
  for (let i = 1; i < xs.length - 1; i++) {
    const [a, b, c] = [ys[i - 1]!, ys[i]!, ys[i + 1]!];
    const sign = b >= a && b > c ? 1 : b <= a && b < c ? -1 : 0;
    if (!sign || !Number.isFinite(a + b + c)) continue;
    let low = xs[i - 1]!, high = xs[i + 1]!;
    for (let n = 0; n < 60; n++) {
      const third = (high - low) / 3;
      if (sign * g(low + third) < sign * g(high - third)) low += third;
      else high -= third;
    }
    const x = (low + high) / 2, y = g(x);
    // Ni ruido de redondeo, ni el borde de una asíntota o un escalón.
    const rise = Math.max(Math.abs(b - a), Math.abs(b - c));
    const higher = sign * y > sign * a && sign * y > sign * c;
    if (higher && rise > 1e-13 * Math.abs(b) && Math.abs(y - b) <= rise && isSmooth(g, x, window.unit, rise)) extremes.push({ x, y, kind: sign > 0 ? 'maximum' : 'minimum' });
  }

  const roots = zeros(g, xs);
  // Las que tocan el eje sin cruzarlo son un extremo a altura cero.
  for (const { x, y } of extremes) {
    if (Math.abs(y) < window.unit * 1e-6 && !roots.some((root) => Math.abs(root - x) < window.unit)) roots.push(x);
  }
  const few = <T>(list: readonly T[]): readonly T[] => (list.length <= LIMIT ? list : []);
  const start = g(0);
  const intercept = Number.isFinite(start) && xs[0]! <= 0 && xs.at(-1)! >= 0;
  return [
    ...few(roots).map((x): Special => ({ x, y: 0, kind: 'root' })),
    ...few(extremes.filter(({ x }) => !roots.some((root) => Math.abs(root - x) < window.unit))),
    ...(intercept ? [{ x: 0, y: start, kind: 'intercept' } as const] : []),
    ...others.flatMap((other, index) => (other ? few(zeros((x) => g(x) - other(x, 0), xs)).map((x): Special => ({ x, y: g(x), kind: 'intersection', other: index })) : [])),
  ];
}

/** Muy cerca del extremo la función apenas cambia; junto a un salto, sigue cambiando igual. */
const isSmooth = (g: (x: number) => number, x: number, unit: number, rise: number): boolean =>
  [-1, 1].every((side) => Math.abs(g(x + side * unit * 1e-3) - g(x)) <= rise * 0.1);
