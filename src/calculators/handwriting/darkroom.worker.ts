/** Aplica los filtros y busca los trazos fuera del hilo de la página, y aparte del lector: así la imagen se ve cambiar aunque se esté leyendo. */
import { autoTone } from './auto';
import { filtered, type Pixels } from './filters';
import type { Stroke } from './ink';
import { strokesOf, type Gray } from './photo';
import type { Tone } from './tone';

/** Qué parte interesa de la imagen: lo demás solo ayuda a ver si hay cuadrícula. */
export interface Inner { readonly left: number; readonly top: number; readonly width: number; readonly height: number }
export interface Plate { readonly image: Pixels; readonly unit: number; readonly inner: Inner }
/** Sin `tone`, los filtros se eligen solos. */
export interface Order extends Plate { readonly id: number; readonly tone: Tone | undefined; readonly want: 'strokes' | 'light' }
export interface Failure { readonly id: number; readonly failed: true }
export interface Print { readonly id: number; readonly tone: Tone; readonly strokes?: readonly Stroke[]; readonly gray?: Gray }

function cut({ width, light }: Gray, { left, top, ...size }: Inner): Gray {
  if (size.width === width && size.width * size.height === light.length) return { width, height: size.height, light };
  const part = new Uint8Array(size.width * size.height);
  for (let y = 0; y < size.height; y++) part.set(light.subarray((top + y) * width + left, (top + y) * width + left + size.width), y * size.width);
  return { ...size, light: part };
}

onmessage = ({ data: { id, image, unit, inner, want, ...order } }: MessageEvent<Order>) => {
  try {
    const tone = order.tone ?? autoTone(image, unit), gray = cut(filtered(image, tone, unit), inner);
    postMessage((want === 'light' ? { id, tone, gray } : { id, tone, strokes: strokesOf(gray) }) satisfies Print);
  } catch {
    postMessage({ id, failed: true } satisfies Failure); // sin respuesta, la cámara se quedaría esperando
  }
};
