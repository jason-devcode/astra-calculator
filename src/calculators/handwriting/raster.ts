/** Convierte un símbolo en lo que mira la red. Tiene que coincidir con `raster.py`, con el que se entrenó. */
import { frameOf, heightOf, simplify, widthOf, type Stroke } from './ink';

export const SIDE = 32;
export const CHANNELS = 4;
const MARGIN = 5;
/** Tramos que admite; con más, se toman repartidos. */
const SEGMENTS = 32;
/** Mitad del grosor más el medio píxel del borde suavizado. */
const REACH = 1.5;

/** Tramos ax, ay, bx, by encajados en el cuadro, sin deformar. */
export function segmentsOf(strokes: readonly Stroke[]): number[][] {
  const frame = frameOf(strokes);
  const size = Math.max(widthOf(frame), heightOf(frame), 1e-3);
  const scale = (SIDE - MARGIN) / size;
  const middle = (SIDE - 1) / 2;
  const x = (value: number): number => middle + (value - (frame.left + frame.right) / 2) * scale;
  const y = (value: number): number => middle + (value - (frame.top + frame.bottom) / 2) * scale;
  const segments = strokes.flatMap((stroke) => {
    const points = simplify(stroke, size * 0.012);
    if (points.length === 2) return [[x(points[0]!), y(points[1]!), x(points[0]!) + 0.3, y(points[1]!) + 0.3]];
    return Array.from({ length: points.length / 2 - 1 }, (_, i) => [x(points[i * 2]!), y(points[i * 2 + 1]!), x(points[i * 2 + 2]!), y(points[i * 2 + 3]!)]);
  });
  if (segments.length <= SEGMENTS) return segments;
  return Array.from({ length: SEGMENTS }, (_, i) => segments[Math.floor((i * (segments.length - 1)) / (SEGMENTS - 1))]!);
}

/** Cuatro mapas según la dirección del trazo: horizontal, vertical y las dos diagonales. Así un 1 no se parece a un 7. */
export function rasterize(strokes: readonly Stroke[]): Float32Array {
  const image = new Float32Array(CHANNELS * SIDE * SIDE);
  for (const [ax, ay, bx, by] of segmentsOf(strokes) as [number, number, number, number][]) {
    const dx = bx - ax, dy = by - ay, square = Math.max(dx * dx + dy * dy, 1e-6), length = Math.max(Math.sqrt(dx * dx + dy * dy), 1e-6);
    const ux = dx / length, uy = dy / length;
    const weights = [Math.abs(ux), Math.abs(uy), Math.max(2 * ux * uy, 0), Math.max(-2 * ux * uy, 0)];
    const from = (a: number, b: number): number => Math.max(Math.floor(Math.min(a, b) - REACH), 0);
    const to = (a: number, b: number): number => Math.min(Math.ceil(Math.max(a, b) + REACH), SIDE - 1);
    for (let y = from(ay, by); y <= to(ay, by); y++) {
      for (let x = from(ax, bx); x <= to(ax, bx); x++) {
        const t = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / square, 0), 1);
        const cover = Math.min(REACH - Math.hypot(x - ax - t * dx, y - ay - t * dy), 1);
        if (cover <= 0) continue;
        for (let channel = 0; channel < CHANNELS; channel++) {
          const at = (channel * SIDE + y) * SIDE + x;
          image[at] = Math.max(image[at]!, cover * weights[channel]!);
        }
      }
    }
  }
  return image;
}
