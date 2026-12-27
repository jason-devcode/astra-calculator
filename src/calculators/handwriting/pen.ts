import type { Dispose } from '@/core/contracts';
import type { Stroke } from './ink';

interface Pen {
  /** El trazo a medias, para dibujarlo; null si se abandona. */
  move(points: number[] | null): void;
  end(stroke: Stroke): void;
}

/** Un trazo cada vez con dedo, lápiz o ratón. Un segundo dedo se ignora: suele ser la palma. */
export function bindPen(host: HTMLElement, pen: Pen): Dispose {
  const stop = new AbortController();
  const { signal } = stop;
  let active: { id: number; points: number[] } | null = null;

  const add = (event: PointerEvent): void => {
    const { left, top } = host.getBoundingClientRect();
    // Entre dos avisos el lápiz pasa por más puntos: sin ellos las curvas rápidas salen con picos.
    const passed = event.getCoalescedEvents?.() ?? [];
    for (const { clientX, clientY } of passed.length ? passed : [event]) active!.points.push(clientX - left, clientY - top);
  };

  host.addEventListener('pointerdown', (event) => {
    if (active || event.button !== 0) return;
    host.setPointerCapture(event.pointerId);
    active = { id: event.pointerId, points: [] };
    add(event);
    pen.move(active.points);
  }, { signal });
  host.addEventListener('pointermove', (event) => {
    if (active?.id !== event.pointerId) return;
    add(event);
    pen.move(active.points);
  }, { signal });
  host.addEventListener('pointerup', (event) => {
    if (active?.id !== event.pointerId) return;
    const { points } = active;
    active = null;
    pen.end(points);
  }, { signal });
  host.addEventListener('pointercancel', (event) => {
    if (active?.id !== event.pointerId) return;
    active = null;
    pen.move(null);
  }, { signal });
  return () => stop.abort();
}
