/** Moverse por el papel: rueda, dos dedos, el botón central o la tecla de espacio, como en cualquier programa de dibujo. */
import type { Dispose } from '@/core/contracts';
import type { Grip } from './cursor';

interface Moves {
  pan(dx: number, dy: number): void;
  zoom(factor: number, x: number, y: number): void;
  /** Un toque sin arrastrar, cuando se mueve con la mano. */
  tap(x: number, y: number): void;
  /** Si ahora un dedo o el ratón mueven el papel en vez de escribir. */
  holds(): boolean;
  /** Si hay un trazo a medias con un lápiz: los dedos son la mano apoyada. */
  writes(): boolean;
  /** El papel se va a mover (`ready`), se está moviendo, o ya no: para el cursor. */
  grip(now: Grip | undefined): void;
}

/** Cuánto amplía cada paso de la rueda. */
const WHEEL = 0.0025;
const TAP = 6;

export function bindGestures(host: HTMLElement, moves: Moves): Dispose {
  const stop = new AbortController(), { signal } = stop, capture = { signal, capture: true };
  const fingers = new Map<number, { x: number; y: number }>();
  let space = false, drag: { id: number; x: number; y: number; far: number } | null = null;
  const place = (event: { clientX: number; clientY: number }): { x: number; y: number } => { const { left, top } = host.getBoundingClientRect(); return { x: event.clientX - left, y: event.clientY - top }; };

  host.addEventListener('wheel', (event) => {
    event.preventDefault();
    const { x, y } = place(event), unit = event.deltaMode === 1 ? 16 : 1;
    // Pellizcar en un panel táctil llega como rueda con Ctrl.
    if (event.ctrlKey || event.metaKey) moves.zoom(Math.exp(-event.deltaY * unit * WHEEL * (Math.abs(event.deltaY) < 40 ? 4 : 1)), x, y);
    else if (event.shiftKey && !event.deltaX) moves.pan(-event.deltaY * unit, 0);
    else moves.pan(-event.deltaX * unit, -event.deltaY * unit);
  }, { signal, passive: false });

  host.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch') {
      if (event.isPrimary) fingers.clear(); // el primero que se apoya: no queda ninguno de antes
      fingers.set(event.pointerId, place(event));
    }
    if (fingers.size > 1) {
      drag = null;
      moves.grip(undefined);
      if (moves.holds()) event.stopImmediatePropagation(); // con la mano, el segundo dedo tampoco escribe
      return;
    }
    if (event.button === 1 || (event.button === 0 && (space || moves.holds()))) {
      event.preventDefault();
      event.stopImmediatePropagation(); // el lápiz no se entera
      host.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, ...place(event), far: 0 };
      moves.grip('moving');
    }
  }, capture);
  host.addEventListener('pointermove', (event) => {
    const now = place(event), before = fingers.get(event.pointerId);
    if (before && fingers.size === 2 && !moves.writes()) {
      const [other] = [...fingers].filter(([id]) => id !== event.pointerId).map(([, finger]) => finger) as [{ x: number; y: number }];
      const was = Math.hypot(before.x - other.x, before.y - other.y), is = Math.hypot(now.x - other.x, now.y - other.y);
      moves.pan((now.x - before.x) / 2, (now.y - before.y) / 2);
      if (was > 10 && is > 10) moves.zoom(is / was, (now.x + other.x) / 2, (now.y + other.y) / 2);
    } else if (drag?.id === event.pointerId) {
      moves.pan(now.x - drag.x, now.y - drag.y);
      drag = { ...drag, ...now, far: drag.far + Math.hypot(now.x - drag.x, now.y - drag.y) };
    }
    if (before) fingers.set(event.pointerId, now);
  }, capture);
  for (const end of ['pointerup', 'pointercancel'] as const) host.addEventListener(end, (event) => {
    fingers.delete(event.pointerId);
    if (drag?.id !== event.pointerId) return;
    if (end === 'pointerup' && drag.far < TAP && event.button === 0) moves.tap(drag.x, drag.y);
    drag = null;
    moves.grip(space ? 'ready' : undefined);
  }, capture);

  document.addEventListener('keydown', (event) => {
    if (event.key !== ' ' || !host.clientWidth || (event.target as Element).closest?.('input, textarea, button, a')) return;
    space = true;
    if (!drag) moves.grip('ready');
    event.preventDefault();
  }, { signal });
  document.addEventListener('keyup', (event) => {
    if (event.key !== ' ' || !space) return;
    space = false;
    if (!drag) moves.grip(undefined);
  }, { signal });
  return () => stop.abort();
}
