import type { Dispose } from '@/core/contracts';

interface Gestures {
  move(dx: number, dy: number): void;
  scale(factor: number, x: number, y: number): void;
  tap(x: number, y: number): void;
  /** Ratón encima, sin pulsar. */
  hover(x: number, y: number): void;
  leave(): void;
  /** Lo que haya bajo el puntero que se pueda arrastrar; null para mover la gráfica. */
  grab(x: number, y: number): ((x: number, y: number) => void) | null;
}

/** Menos que esto es un toque, no un arrastre: el dedo siempre tiembla. */
const STILL = 5;

/** Ratón, dedo, pellizco y rueda sobre `host`, en sus coordenadas. */
export function bindGestures(host: HTMLElement, on: Gestures): Dispose {
  const stop = new AbortController();
  const { signal } = stop;
  const pointers = new Map<number, { x: number; y: number }>();
  let start = { x: 0, y: 0 };
  let still = false;
  let dragged: ReturnType<Gestures['grab']> = null;

  const locate = (event: MouseEvent): { x: number; y: number } => {
    const { left, top } = host.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  };
  /** Centro y separación de los dedos. */
  const spread = (): { x: number; y: number; gap: number } => {
    const [a, b = a] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }?];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, gap: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  host.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    host.setPointerCapture(event.pointerId);
    const at = locate(event);
    pointers.set(event.pointerId, at);
    still = pointers.size === 1;
    start = at;
    dragged = still ? on.grab(at.x, at.y) : null;
  }, { signal });

  host.addEventListener('pointermove', (event) => {
    const at = locate(event);
    if (!pointers.has(event.pointerId)) {
      if (event.pointerType === 'mouse') on.hover(at.x, at.y);
      return;
    }
    if (still && Math.hypot(at.x - start.x, at.y - start.y) < STILL) return;
    still = false;
    const before = spread();
    pointers.set(event.pointerId, at);
    const after = spread();
    if (dragged) return dragged(at.x, at.y);
    on.move(after.x - before.x, after.y - before.y);
    if (before.gap > 0 && after.gap > 0) on.scale(after.gap / before.gap, after.x, after.y);
  }, { signal });

  const release = (event: PointerEvent): void => {
    if (!pointers.delete(event.pointerId)) return;
    if (still && event.type === 'pointerup') on.tap(start.x, start.y);
    still = false;
    dragged = null;
  };
  host.addEventListener('pointerup', release, { signal });
  host.addEventListener('pointercancel', release, { signal });
  host.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse' && pointers.size === 0) on.leave();
  }, { signal });

  host.addEventListener('wheel', (event) => {
    event.preventDefault();
    const { x, y } = locate(event);
    const pixels = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 33 : 1);
    on.scale(Math.exp(-Math.max(-300, Math.min(300, pixels)) * 0.002), x, y);
  }, { signal, passive: false });

  return () => stop.abort();
}
