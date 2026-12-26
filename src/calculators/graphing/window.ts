/** Trozo de plano que se ve: el centro y cuánto mide un píxel en cada eje. Iguales, un círculo se ve redondo. */
export interface Window {
  readonly x: number;
  readonly y: number;
  readonly ux: number;
  readonly uy: number;
}
export interface Size {
  readonly width: number;
  readonly height: number;
}
export interface Point {
  readonly x: number;
  readonly y: number;
}

export const initialWindow: Window = { x: 0, y: 0, ux: 0.05, uy: 0.05 };

const NEAREST = 1e-10;
const FARTHEST = 1e10;
/** Lejos del origen quedan menos decimales: más cerca de esto, píxeles vecinos serían el mismo número. */
const PRECISION = 1e-12;
const LIMIT = 1e12;

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

export const toWorld = (w: Window, { width, height }: Size, px: number, py: number): Point =>
  ({ x: w.x + (px - width / 2) * w.ux, y: w.y - (py - height / 2) * w.uy });

export const toPixel = (w: Window, { width, height }: Size, x: number, y: number): Point =>
  ({ x: width / 2 + (x - w.x) / w.ux, y: height / 2 - (y - w.y) / w.uy });

export function pan(w: Window, dx: number, dy: number): Window {
  return { ...w, x: clamp(w.x - dx * w.ux, -LIMIT, LIMIT), y: clamp(w.y + dy * w.uy, -LIMIT, LIMIT) };
}

/** `factor` mayor que 1 acerca. El punto bajo (px, py) no se mueve. */
export function zoom(w: Window, size: Size, px: number, py: number, factor: number): Window {
  const { x, y } = toWorld(w, size, px, py);
  const nearest = Math.max(NEAREST, Math.max(Math.abs(x), Math.abs(y)) * PRECISION);
  // El mismo factor para los dos ejes, el que ambos admitan: así no se deforma.
  const [small, large] = [Math.min(w.ux, w.uy), Math.max(w.ux, w.uy)];
  const scale = clamp(1 / factor, Math.min(1, nearest / small), Math.max(1, FARTHEST / large));
  return place(x, y, w.ux * scale, w.uy * scale, size, px, py);
}

/** Ventana con esas escalas y el punto (x, y) bajo el píxel (px, py). */
const place = (x: number, y: number, ux: number, uy: number, size: Size, px: number, py: number): Window =>
  ({ ux, uy, x: clamp(x - (px - size.width / 2) * ux, -LIMIT, LIMIT), y: clamp(y + (py - size.height / 2) * uy, -LIMIT, LIMIT) });

export type Axis = 'x' | 'y';

export function rangeOf(w: Window, size: Size, axis: Axis): { min: number; max: number } {
  const half = axis === 'x' ? (size.width / 2) * w.ux : (size.height / 2) * w.uy;
  return { min: w[axis] - half, max: w[axis] + half };
}

/** Cambia un solo eje para que vaya de `min` a `max`; null si no puede ser. */
export function withRange(w: Window, size: Size, axis: Axis, min: number, max: number): Window | null {
  const unit = (max - min) / (axis === 'x' ? size.width : size.height);
  const center = (min + max) / 2;
  if (!(unit >= NEAREST && unit <= FARTHEST) || Math.abs(center) > LIMIT || unit < Math.abs(center) * PRECISION) return null;
  return axis === 'x' ? { ...w, x: center, ux: unit } : { ...w, y: center, uy: unit };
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
