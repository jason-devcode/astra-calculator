/** Trozo de plano que se ve: el centro y cuánto mide un píxel. Es el mismo en ambos ejes: un círculo se ve redondo. */
export interface Window {
  readonly x: number;
  readonly y: number;
  readonly unit: number;
}
export interface Size {
  readonly width: number;
  readonly height: number;
}
export interface Point {
  readonly x: number;
  readonly y: number;
}

export const initialWindow: Window = { x: 0, y: 0, unit: 0.05 };

const NEAREST = 1e-10;
const FARTHEST = 1e10;
/** Lejos del origen quedan menos decimales: más cerca de esto, píxeles vecinos serían el mismo número. */
const PRECISION = 1e-12;
const LIMIT = 1e12;

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

export const toWorld = (w: Window, { width, height }: Size, px: number, py: number): Point =>
  ({ x: w.x + (px - width / 2) * w.unit, y: w.y - (py - height / 2) * w.unit });

export const toPixel = (w: Window, { width, height }: Size, x: number, y: number): Point =>
  ({ x: width / 2 + (x - w.x) / w.unit, y: height / 2 - (y - w.y) / w.unit });

export function pan(w: Window, dx: number, dy: number): Window {
  return { ...w, x: clamp(w.x - dx * w.unit, -LIMIT, LIMIT), y: clamp(w.y + dy * w.unit, -LIMIT, LIMIT) };
}

/** `factor` mayor que 1 acerca. El punto bajo (px, py) no se mueve. */
export function zoom(w: Window, size: Size, px: number, py: number, factor: number): Window {
  const { x, y } = toWorld(w, size, px, py);
  const nearest = Math.max(NEAREST, Math.max(Math.abs(x), Math.abs(y)) * PRECISION);
  const unit = clamp(w.unit / factor, Math.min(nearest, w.unit), FARTHEST);
  return { unit, x: clamp(x - (px - size.width / 2) * unit, -LIMIT, LIMIT), y: clamp(y + (py - size.height / 2) * unit, -LIMIT, LIMIT) };
}

/** Marcas de un eje cada 1, 2 o 5 × 10ⁿ, separadas al menos `gap` píxeles. */
export function ticks(from: number, to: number, unit: number, gap = 70): { step: number; decimals: number; values: number[] } {
  const rough = unit * gap;
  const exponent = Math.floor(Math.log10(rough));
  const lead = rough / 10 ** exponent;
  const digit = lead <= 1 ? 1 : lead <= 2 ? 2 : lead <= 5 ? 5 : 10;
  const step = Number(`${digit}e${exponent}`);
  const decimals = Math.max(0, -exponent - (digit === 10 ? 1 : 0));
  const values: number[] = [];
  // Multiplicar, no acumular: sumar 0,1 muchas veces se desvía.
  for (let n = Math.ceil(from / step); n * step <= to; n++) values.push(Number((n * step).toPrecision(15)) + 0);
  return { step, decimals, values };
}
