import type { Dispose } from '@/core/contracts';
import type { Stroke } from './ink';

/** Lo que va dejando el lápiz: por dónde pasa y cuánto aprieta en cada punto, de 0 a 1. */
/** `touch`, si es un dedo, que tapa lo que escribe. */
export interface Trail { readonly touch: boolean; readonly points: readonly number[]; readonly force: readonly number[]; /** Se borra con el otro extremo del lápiz. */ readonly erases: boolean }

interface Pen {
  /** El trazo a medias, para dibujarlo; null si se abandona. */
  move(trail: Trail | null): void;
  end(trail: Trail): void;
  /** Cuánto sale la tinta por encima del dedo, en píxeles. */
  lift?(): number;
}

/** Cuánto se acerca la tinta al dedo en cada aviso. El resto del camino absorbe el temblor de la mano. */
const FOLLOW = 0.7;
/** Con esta velocidad, en píxeles entre avisos, el trazo es lo más fino que puede ser. */
const FAST = 9;
/** Cuánto cambia el grosor de golpe. */
const EASE = 0.275;
/** Tras usar un lápiz, el tiempo en que un dedo no escribe: suele ser la mano apoyada. */
const PALM = 3000;

/** Apoyado se aprieta más que deprisa: así escribe un boli. Es la cuenta de `perfect-freehand` para quien no mide la presión. */
export const pressed = (before: number, distance: number): number => {
  const speed = Math.min(distance / FAST, 1);
  return Math.min(before + (1 - speed - before) * speed * EASE, 1);
};

/** Al llegar un segundo dedo, lo que lleve menos de estos milisegundos o de estos píxeles no era un trazo. */
const PINCH = 500, SHORT = 40;

/** Un trazo cada vez con dedo, lápiz o ratón. Escribiendo con un dedo, el segundo es siempre para mover el papel. */
export function bindPen(host: HTMLElement, pen: Pen): Dispose {
  const stop = new AbortController();
  const { signal } = stop;
  let active: { id: number; touch: boolean; points: number[]; force: number[]; erases: boolean; tip: [x: number, y: number]; since: number } | null = null;
  let penAt = -Infinity;
  /** Dedos apoyados: con dos no se escribe hasta levantarlos todos. */
  const fingers = new Set<number>();
  let pinching = false;

  function add(event: PointerEvent): void {
    const { left, top } = host.getBoundingClientRect(), { points, force } = active!, lift = active!.touch ? pen.lift?.() ?? 0 : 0;
    // Entre dos avisos el lápiz pasa por más puntos: sin ellos las curvas rápidas salen con picos.
    const passed = event.getCoalescedEvents?.() ?? [];
    for (const { clientX, clientY, pressure } of passed.length ? passed : [event]) {
      const x = clientX - left, y = clientY - top - lift, measured = event.pointerType === 'pen' && pressure > 0;
      active!.tip = [x, y];
      if (!points.length) { points.push(x, y); force.push(measured ? pressure : 0.5); continue; }
      const px = points.at(-2)!, py = points.at(-1)!, nx = px + (x - px) * FOLLOW, ny = py + (y - py) * FOLLOW;
      const distance = Math.hypot(nx - px, ny - py);
      if (distance < 0.1) continue;
      points.push(nx, ny);
      force.push(measured ? pressure : pressed(force.at(-1)!, distance));
    }
  }
  /** La tinta llega hasta el dedo aunque vaya un poco por detrás. */
  const trail = (): Trail => {
    const { points, force, erases, tip, touch } = active!;
    const far = Math.hypot(tip[0] - points.at(-2)!, tip[1] - points.at(-1)!) > 0.1;
    return { points: far ? [...points, ...tip] : [...points], force: far ? [...force, force.at(-1)!] : [...force], erases, touch };
  };

  host.addEventListener('pointerdown', (event) => {
    const touch = event.pointerType === 'touch';
    if (touch) {
      if (event.isPrimary) { fingers.clear(); pinching = false; } // el primero que se apoya: no queda ninguno de antes
      fingers.add(event.pointerId);
      if (active?.touch && active.id !== event.pointerId) {
        const { points, since } = active, done = trail();
        const path = points.reduce((sum, value, i) => (i < 2 || i % 2 ? sum : sum + Math.hypot(value - points[i - 2]!, points[i + 1]! - points[i - 1]!)), 0);
        active = null;
        pinching = true;
        // Lo que ya era un trazo se queda; lo recién empezado, no.
        if (event.timeStamp - since < PINCH || path < SHORT) pen.move(null);
        else pen.end(done);
      }
      if (pinching || fingers.size > 1) return;
    }
    // 5 es la goma del lápiz.
    if ((event.button !== 0 && event.button !== 5) || (touch && event.timeStamp - penAt < PALM)) return;
    if (active && !(active.touch && !touch)) return; // el lápiz manda sobre la mano que ya estaba apoyada
    host.setPointerCapture(event.pointerId);
    active = { id: event.pointerId, touch, points: [], force: [], erases: event.button === 5, tip: [0, 0], since: event.timeStamp };
    add(event);
    pen.move(trail());
  }, { signal });
  host.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'pen') penAt = event.timeStamp;
    if (active?.id !== event.pointerId) return;
    add(event);
    pen.move(trail());
  }, { signal });
  const lift = (event: PointerEvent): void => { fingers.delete(event.pointerId); if (!fingers.size) pinching = false; };
  host.addEventListener('pointerup', (event) => {
    lift(event);
    if (active?.id !== event.pointerId) return;
    const done = trail();
    active = null;
    pen.end(done);
  }, { signal });
  host.addEventListener('pointercancel', (event) => {
    lift(event);
    if (active?.id !== event.pointerId) return;
    active = null;
    pen.move(null);
  }, { signal });
  return () => stop.abort();
}

/** Los trazos que toca un punto de la goma, de ese radio. */
export function touched(strokes: readonly Stroke[], x: number, y: number, reach: number): number[] {
  return strokes.flatMap((stroke, i) => {
    for (let k = 0; k < Math.max(stroke.length - 2, 1); k += 2) {
      const ax = stroke[k]!, ay = stroke[k + 1]!, dx = (stroke[k + 2] ?? ax) - ax, dy = (stroke[k + 3] ?? ay) - ay;
      const t = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / Math.max(dx * dx + dy * dy, 1e-6), 0), 1);
      if (Math.hypot(x - ax - t * dx, y - ay - t * dy) <= reach) return [i];
    }
    return [];
  });
}
