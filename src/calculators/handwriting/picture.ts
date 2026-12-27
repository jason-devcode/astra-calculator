/** La hoja como la ve el modelo de imagen. Tiene que parecerse a `data.py`, con el que se entrenó. */
import { frameOf, heightOf, simplify, widthOf, type Stroke } from './ink';
import { cover } from './raster';

export const HEIGHT = 128;
const WIDEST = 512;
const MARGIN = 8;
/** El ancho va de 64 en 64: una fórmula corta se lee antes. */
const STEP = 64;
/** Grosor del trazo hasta donde empieza a difuminarse. */
const REACH = 1.5;

export interface Picture { readonly width: number; /** De 0 a 1, tinta clara sobre fondo oscuro. */ readonly pixels: Float32Array }

/** Cuánto se encoge o se amplía lo escrito para que quepa. */
export function scaleOf(strokes: readonly Stroke[]): number {
  const frame = frameOf(strokes);
  return Math.min((WIDEST - 2 * MARGIN) / Math.max(widthOf(frame), 1e-3), (HEIGHT - 2 * MARGIN) / Math.max(heightOf(frame), 1e-3));
}

/** Lo escrito, ajustado al cuadro sin deformarlo y centrado. */
export function pictureOf(strokes: readonly Stroke[]): Picture {
  const frame = frameOf(strokes);
  const scale = scaleOf(strokes);
  const width = Math.min(Math.max(Math.ceil((widthOf(frame) * scale + 2 * MARGIN) / STEP), 1) * STEP, WIDEST);
  const left = (width - widthOf(frame) * scale) / 2 - frame.left * scale, top = (HEIGHT - heightOf(frame) * scale) / 2 - frame.top * scale;
  const pixels = new Float32Array(width * HEIGHT);
  const put = (at: number, amount: number): void => { pixels[at] = Math.max(pixels[at]!, amount); };
  for (const stroke of strokes) {
    const points = simplify(stroke, 0.25 / scale).map((value, i) => value * scale + (i % 2 ? top : left));
    for (let i = 0; i < Math.max(points.length - 2, 1); i += 2) {
      const [ax, ay, bx = ax, by = ay] = points.slice(i, i + 4) as [number, number, number?, number?];
      cover([ax, ay, bx, by], REACH, width, HEIGHT, put);
    }
  }
  return { width, pixels };
}
