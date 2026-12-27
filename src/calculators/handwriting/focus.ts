/** El recuadro de enfoque: solo se lee lo que queda dentro. */
import type { Dispose } from '@/core/contracts';

/** En partes de la imagen, de 0 a 1. */
export interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

export const middleBox: Box = { x: 0.05, y: 0.35, width: 0.9, height: 0.3 };
const LEAST = 0.1;

const clamp = (value: number, from: number, to: number): number => Math.min(Math.max(value, from), to);

export const moved = (box: Box, dx: number, dy: number): Box => ({ ...box, x: clamp(box.x + dx, 0, 1 - box.width), y: clamp(box.y + dy, 0, 1 - box.height) });
/** La esquina de abajo a la derecha se mueve; la de arriba a la izquierda no. */
export const resized = (box: Box, dx: number, dy: number): Box => ({ ...box, width: clamp(box.width + dx, LEAST, 1 - box.x), height: clamp(box.height + dy, LEAST, 1 - box.y) });

const ARROWS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const NUDGE = 0.02;

/** Arrastrar mueve; desde la esquina, agranda. Con el teclado, las flechas, y con Mayúsculas agrandan. `size` es lo que mide la imagen en pantalla. */
export function bindFocus(element: HTMLElement, size: () => readonly [number, number], change: (next: (box: Box) => Box) => void): Dispose {
  const stop = new AbortController(), { signal } = stop;
  let grip: { id: number; x: number; y: number; act: typeof moved } | null = null;
  element.addEventListener('pointerdown', (event) => {
    if (grip || event.button !== 0) return;
    element.setPointerCapture(event.pointerId);
    grip = { id: event.pointerId, x: event.clientX, y: event.clientY, act: (event.target as Element).closest('[data-grip]') ? resized : moved };
  }, { signal });
  element.addEventListener('pointermove', (event) => {
    if (grip?.id !== event.pointerId) return;
    const { x, y, act } = grip, [width, height] = size();
    grip = { ...grip, x: event.clientX, y: event.clientY };
    change((box) => act(box, (event.clientX - x) / width, (event.clientY - y) / height));
  }, { signal });
  for (const end of ['pointerup', 'pointercancel'] as const) element.addEventListener(end, () => { grip = null; }, { signal });
  element.addEventListener('keydown', (event) => {
    const way = ARROWS[event.key];
    if (!way) return;
    event.preventDefault();
    change((box) => (event.shiftKey ? resized : moved)(box, way[0] * NUDGE, way[1] * NUDGE));
  }, { signal });
  return () => stop.abort();
}
