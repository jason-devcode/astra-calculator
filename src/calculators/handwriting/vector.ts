/** Vectorizar: de lo escrito en una imagen a trazos limpios con su grosor, y de vuelta a una imagen nítida. */
import { keysOf, type Nib, type Stroke } from './ink';
import { linesOf, type Gray } from './photo';
import { tidy } from './tidy';

/** `widths` es lo ancho de cada trazo en cada punto. */
export interface Curves { readonly strokes: readonly Stroke[]; readonly widths: readonly (readonly number[])[] }

/** Cuánto puede engordar un trazo sobre lo que mide casi siempre: en un cruce se junta con otro, y no es más ancho por eso. */
const SWELL = 1.35;
/** Qué parte del trazo se mira a cada lado para que el grosor cambie poco a poco. */
const EASE = 0.08;

const middle = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1]!;

/** Los trazos, con las rectas rectas, los círculos redondos y las curvas sin los escalones de los píxeles. `unit` es lo que mide en esta imagen un píxel de una corriente. */
export function curvesOf(photo: Gray, unit: number): Curves {
  const curves = linesOf(photo, true).map(({ line, widths }) => {
    const clean = line.length > 4 ? tidy(line, undefined, unit).stroke : line, keys = keysOf(clean, 0.3), last = Math.max(clean.length / 2 - 1, 1), most = middle(widths) * SWELL, ease = Math.round(widths.length * EASE);
    const widthAt = (part: number): number => {
      const at = Math.round(part * (widths.length - 1)), near = widths.slice(Math.max(at - ease, 0), at + ease + 1);
      return near.reduce((sum, width) => sum + Math.min(width, most), 0) / near.length;
    };
    // Una recta se queda en sus dos puntas: el grosor de en medio también cuenta.
    const kept = keys.length > 2 || ease === 0 ? keys : [0, 0.25, 0.5, 0.75, 1].map((part) => Math.round(part * last)).filter((key, i, all) => key !== all[i - 1]);
    return { stroke: kept.flatMap((key) => [clean[key * 2]!, clean[key * 2 + 1]!]), widths: kept.map((key) => widthAt(key / last)) };
  });
  return { strokes: curves.map(({ stroke }) => stroke), widths: curves.map(({ widths }) => widths) };
}

/** El lápiz con el que ese trazo sale así de ancho en la hoja: la presión va de 0,55 a 1,45 veces el grosor (outlineOf). */
export function nibOf(widths: readonly number[], scale: number): Nib {
  const size = middle(widths);
  return { size: size * scale, photo: true, force: widths.map((width) => Math.min(Math.max((width / size - 0.55) / 0.9, 0), 1)) };
}

/** Los trazos dibujados sobre blanco, con el borde suave de un solo píxel. */
export function traced({ strokes, widths }: Curves, width: number, height: number): Gray {
  const light = new Uint8Array(width * height).fill(255);
  strokes.forEach((stroke, i) => {
    const wide = widths[i]!;
    for (let k = 0; k < Math.max(stroke.length - 2, 1); k += 2) {
      const ax = stroke[k]!, ay = stroke[k + 1]!, dx = (stroke[k + 2] ?? ax) - ax, dy = (stroke[k + 3] ?? ay) - ay, square = Math.max(dx * dx + dy * dy, 1e-6), from = wide[k / 2]! / 2, grows = (wide[k / 2 + 1] ?? wide[k / 2]!) / 2 - from, reach = Math.max(from, from + grows);
      const left = Math.max(Math.floor(Math.min(ax, ax + dx) - reach - 1), 0), right = Math.min(Math.ceil(Math.max(ax, ax + dx) + reach + 1), width - 1);
      for (let y = Math.max(Math.floor(Math.min(ay, ay + dy) - reach - 1), 0); y <= Math.min(Math.ceil(Math.max(ay, ay + dy) + reach + 1), height - 1); y++) for (let x = left; x <= right; x++) {
        const along = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / square, 0), 1), away = Math.hypot(x - ax - along * dx, y - ay - along * dy) - from - along * grows;
        if (away >= 0.5) continue;
        const value = away <= -0.5 ? 0 : Math.round((away + 0.5) * 255), at = y * width + x;
        if (value < light[at]!) light[at] = value;
      }
    }
  });
  return { width, height, light };
}
