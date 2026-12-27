/** El papel: blanco, cuadriculado o de líneas. */
import type { View } from './view';

export const PAPERS = ['blank', 'squares', 'lines'] as const;
export interface Paper {
  readonly kind: (typeof PAPERS)[number];
  /** Lado del cuadro, o distancia entre líneas, en unidades del papel. */
  readonly gap: number;
  /** Hoja clara con margen rojo y tinta azul, también con el tema oscuro. */
  readonly notebook: boolean;
  /** Lo escrito se apoya en las líneas. */
  readonly magnet: boolean;
}
export const plainPaper: Paper = { kind: 'blank', gap: 48, notebook: false, magnet: true };
export const GAPS = { min: 24, max: 120 } as const;

/** Más juntas que esto en la pantalla, las líneas estorban: se pinta una de cada varias. */
const CLOSE = 9;

/** Las líneas a la vista, en píxeles de la pantalla. */
export function linesOf({ kind, gap }: Pick<Paper, 'kind' | 'gap'>, view: View, width: number, height: number): (readonly [ax: number, ay: number, bx: number, by: number])[] {
  if (kind === 'blank') return [];
  const step = gap * 5 ** Math.max(Math.ceil(Math.log(CLOSE / (gap * view.zoom)) / Math.log(5)), 0);
  const places = (from: number, size: number): number[] => Array.from({ length: Math.floor((from + size / view.zoom) / step) - Math.ceil(from / step) + 1 }, (_, i) => Math.round(((Math.ceil(from / step) + i) * step - from) * view.zoom) + 0.5);
  return [
    ...places(view.y, height).map((y) => [0, y, width, y] as const),
    ...(kind === 'squares' ? places(view.x, width).map((x) => [x, 0, x, height] as const) : []),
  ];
}

export function readPaper(raw: unknown): Paper {
  const { kind, gap, notebook, magnet } = (raw ?? {}) as Record<string, unknown>;
  return { kind: PAPERS.find((name) => name === kind) ?? plainPaper.kind, gap: typeof gap === 'number' && gap >= GAPS.min && gap <= GAPS.max ? gap : plainPaper.gap, notebook: notebook === true, magnet: magnet !== false };
}

/** Dónde cae el margen del cuaderno en la pantalla. */
export const marginOf = ({ gap }: Paper, view: View): number => Math.round((-gap / 2 - view.x) * view.zoom) + 0.5;
