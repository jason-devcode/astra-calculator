/** Texto y figuras para acompañar a las fórmulas. No son trazos: el lector no los ve ni cuentan para separar expresiones. */
import { frameOf, type Frame, type Stroke } from './ink';
import { changeX, changeY, growth, type Change } from './transform';

export const SHAPES = ['arrow', 'line', 'box', 'ellipse', 'diamond', 'bubble'] as const;
export type Shape = (typeof SHAPES)[number];
interface Place { readonly x: number; readonly y: number; /** Hasta dónde llega desde ahí; en una flecha pueden ser negativos. */ readonly width: number; readonly height: number; /** Grosor de la línea, o alto de la letra. */ readonly size: number }
export type Figure = (Place & { readonly kind: Shape }) | (Place & { readonly kind: 'text'; readonly text: string });

export const FIGURES = 500, TEXT = 2000;
/** Alto de cada renglón, en alturas de letra. */
export const LEADING = 1.3;

const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, count: number): number[] =>
  Array.from({ length: count + 1 }, (_, i) => { const angle = from + ((to - from) * i) / count; return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)]; }).flat();

/** Las líneas con las que se dibuja. Un texto no tiene. */
export function linesOfFigure(figure: Figure): Stroke[] {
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

export function frameOfFigure(figure: Figure): Frame {
  return figure.kind === 'text' ? { left: figure.x, top: figure.y, right: figure.x + figure.width, bottom: figure.y + figure.height } : frameOf(linesOfFigure(figure));
}

/** La figura que se arrastra de un punto a otro. Solo a flechas y líneas les importa el sentido. */
export function drawn(kind: Shape, from: readonly [number, number], to: readonly [number, number], size: number): Figure {
  const [ax, ay] = from, [bx, by] = to;
  if (kind === 'arrow' || kind === 'line') return { kind, x: ax, y: ay, width: bx - ax, height: by - ay, size };
  return { kind, x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(bx - ax), height: Math.abs(by - ay), size };
}
/** La misma figura, movida o con otro tamaño. */
export function changeFigure(figure: Figure, change: Change): Figure {
  return { ...figure, x: changeX(change, figure.x), y: changeY(change, figure.y), width: figure.width * change.wide, height: figure.height * change.high, size: figure.size * growth(change) };
}
/** Las puntas que se pueden mover por separado: x0, y0, x1, y1… */
export const pointsOfFigure = (figure: Figure): number[] => (figure.kind === 'arrow' || figure.kind === 'line' ? [figure.x, figure.y, figure.x + figure.width, figure.y + figure.height] : []);
/** Con una de sus puntas en otro sitio. */
export function withPoint(figure: Figure, at: number, x: number, y: number): Figure {
  if (at === 0) return { ...figure, x, y, width: figure.x + figure.width - x, height: figure.y + figure.height - y };
  return { ...figure, width: x - figure.x, height: y - figure.y };
}

/** Si un punto la toca: su línea, o cualquier parte de un texto. */
export function touchesFigure(figure: Figure, x: number, y: number, reach: number, touched: (strokes: readonly Stroke[], x: number, y: number, reach: number) => readonly number[]): boolean {
  if (figure.kind !== 'text') return touched(linesOfFigure(figure), x, y, reach + figure.size / 2).length > 0;
  const { left, top, right, bottom } = frameOfFigure(figure);
  return x > left - reach && x < right + reach && y > top - reach && y < bottom + reach;
}

const isNumber = (raw: unknown): raw is number => typeof raw === 'number' && Number.isFinite(raw) && Math.abs(raw) < 1e6;
export function readFigure(raw: unknown): Figure[] {
  const { kind, x, y, width, height, size, text } = (raw ?? {}) as Record<string, unknown>;
  if (![x, y, width, height, size].every(isNumber) || !((size as number) > 0)) return [];
  const place = { x, y, width, height, size } as Place;
  if (kind === 'text') return typeof text === 'string' && text.length > 0 && text.length <= TEXT ? [{ ...place, kind, text }] : [];
  const shape = SHAPES.find((name) => name === kind);
  return shape ? [{ ...place, kind: shape }] : [];
}
