/** Qué parte del papel se ve: su esquina, en unidades del papel, y cuánto se amplía. El papel no tiene bordes. */
import { heightOf, widthOf, type Frame } from './ink';

export interface View { readonly x: number; readonly y: number; readonly zoom: number }
export const plainView: View = { x: 0, y: 0, zoom: 1 };
export const NEAREST = 30, FARTHEST = 0.1;

const limit = (zoom: number): number => Math.min(Math.max(zoom, FARTHEST), NEAREST);

/** Amplía o reduce sin que se mueva el punto que hay bajo el dedo. */
export function zoomed(view: View, factor: number, x: number, y: number): View {
  const zoom = limit(view.zoom * factor);
  return { x: view.x + x / view.zoom - x / zoom, y: view.y + y / view.zoom - y / zoom, zoom };
}
export const panned = (view: View, dx: number, dy: number): View => ({ ...view, x: view.x - dx / view.zoom, y: view.y - dy / view.zoom });

/** Todo eso a la vista y centrado, sin ampliarlo más de lo natural. */
export function fitted(frame: Frame, width: number, height: number, largest = 1): View {
  const margin = Math.min(24, width / 8, height / 8);
  const zoom = limit(Math.min((width - 2 * margin) / Math.max(widthOf(frame), 1), (height - 2 * margin) / Math.max(heightOf(frame), 1), largest));
  return { x: (frame.left + frame.right - width / zoom) / 2, y: (frame.top + frame.bottom - height / zoom) / 2, zoom };
}

export const seen = (view: View, width: number, height: number): Frame => ({ left: view.x, top: view.y, right: view.x + width / view.zoom, bottom: view.y + height / view.zoom });
export const meets = (a: Frame, b: Frame): boolean => a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
export const toPaper = (view: View, points: readonly number[]): number[] => points.map((value, i) => value / view.zoom + (i % 2 ? view.y : view.x));

/** Lo guardado, si vale. */
export function readView(raw: unknown): View {
  const { x, y, zoom } = (raw ?? {}) as Record<string, unknown>;
  return [x, y, zoom].every(Number.isFinite) ? { x: x as number, y: y as number, zoom: limit(zoom as number) } : plainView;
}
