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
export function segmentsOf(strokes: readonly Stroke[]): Segment[] {
  const frame = frameOf(strokes);
  const size = Math.max(widthOf(frame), heightOf(frame), 1e-3);
  const scale = (SIDE - MARGIN) / size;
  const middle = (SIDE - 1) / 2;
  const x = (value: number): number => middle + (value - (frame.left + frame.right) / 2) * scale;
  const y = (value: number): number => middle + (value - (frame.top + frame.bottom) / 2) * scale;
  const segments = strokes.flatMap((stroke): Segment[] => {
    const points = simplify(stroke, size * 0.012);
    if (points.length === 2) return [[x(points[0]!), y(points[1]!), x(points[0]!) + 0.3, y(points[1]!) + 0.3]];
    return Array.from({ length: points.length / 2 - 1 }, (_, i): Segment => [x(points[i * 2]!), y(points[i * 2 + 1]!), x(points[i * 2 + 2]!), y(points[i * 2 + 3]!)]);
  });
  if (segments.length <= SEGMENTS) return segments;
  return Array.from({ length: SEGMENTS }, (_, i) => segments[Math.floor((i * (segments.length - 1)) / (SEGMENTS - 1))]!);
}

type Segment = readonly [ax: number, ay: number, bx: number, by: number];

/** Recorre los píxeles que toca un tramo y cuánto cubre de cada uno, de 0 a 1. `reach` es medio grosor más el borde suavizado. */
export function cover([ax, ay, bx, by]: Segment, reach: number, width: number, height: number, put: (at: number, amount: number) => void): void {
  const dx = bx - ax, dy = by - ay, square = Math.max(dx * dx + dy * dy, 1e-6);
  const from = (a: number, b: number): number => Math.max(Math.floor(Math.min(a, b) - reach), 0);
  const to = (a: number, b: number, size: number): number => Math.min(Math.ceil(Math.max(a, b) + reach), size - 1);
  for (let y = from(ay, by); y <= to(ay, by, height); y++) {
    for (let x = from(ax, bx); x <= to(ax, bx, width); x++) {
      const t = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / square, 0), 1);
      const amount = Math.min(reach - Math.hypot(x - ax - t * dx, y - ay - t * dy), 1);
      if (amount > 0) put(y * width + x, amount);
    }
  }
}

/** Cuatro mapas según la dirección del trazo: horizontal, vertical y las dos diagonales. Así un 1 no se parece a un 7. */
export function rasterize(strokes: readonly Stroke[]): Float32Array {
  const image = new Float32Array(CHANNELS * SIDE * SIDE);
  for (const segment of segmentsOf(strokes)) {
    const [ax, ay, bx, by] = segment, length = Math.max(Math.hypot(bx - ax, by - ay), 1e-6);
    const ux = (bx - ax) / length, uy = (by - ay) / length;
    const weights = [Math.abs(ux), Math.abs(uy), Math.max(2 * ux * uy, 0), Math.max(-2 * ux * uy, 0)];
    cover(segment, REACH, SIDE, SIDE, (at, amount) => {
      weights.forEach((weight, channel) => {
        const place = channel * SIDE * SIDE + at;
        image[place] = Math.max(image[place]!, amount * weight);
      });
    });
  }
  return image;
}
