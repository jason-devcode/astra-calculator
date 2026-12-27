/** Mover una expresión o una figura sin cambiar de herramienta: por su asa, o manteniéndola pulsada hasta que se levanta. */
import type { Dispose } from '@/core/contracts';

interface Carrier<Thing> {
  /** Lo que hay ahí y se puede coger manteniéndolo pulsado, si hay algo. */
  find(x: number, y: number, pointer: string): Thing | undefined;
  /** Un número es una expresión, cogida por su asa. */
  lift(what: Thing | number, x: number, y: number): void;
  move(x: number, y: number): void;
  /** Se suelta; falso si se interrumpe y vuelve a su sitio. */
  drop(done: boolean): void;
}

/** Cuánto hay que mantenerla pulsada, en milisegundos, y cuánto puede temblar el dedo mientras. */
const HOLD = 450, SHAKE = 8;

/** `page` contiene el lienzo y las asas (`data-grip`): escucha antes que el lápiz y los gestos. */
export function bindCarry<Thing>(page: HTMLElement, host: HTMLElement, on: Carrier<Thing>): Dispose {
  const stop = new AbortController(), options = { signal: stop.signal, capture: true };
  let held: { id: number; x: number; y: number; timer: number } | null = null, carried: number | null = null;
  const place = (event: PointerEvent): [number, number] => { const { left, top } = host.getBoundingClientRect(); return [event.clientX - left, event.clientY - top]; };
  const forget = (): void => { clearTimeout(held?.timer); held = null; };

  page.addEventListener('pointerdown', (event) => {
    forget(); // un segundo dedo es para mover el papel
    if (carried !== null || event.button !== 0) return;
    const [x, y] = place(event), target = event.target as Element, grip = target.closest<HTMLElement>('[data-grip]');
    if (grip?.dataset['grip']) {
      event.preventDefault();
      event.stopPropagation();
      grip.setPointerCapture(event.pointerId);
      carried = event.pointerId;
      return on.lift(Number(grip.dataset['grip']), x, y);
    }
    const at = host.contains(target) ? on.find(x, y, event.pointerType) : undefined;
    if (at === undefined) return;
    held = { id: event.pointerId, x, y, timer: window.setTimeout(() => {
      carried = event.pointerId;
      held = null;
      on.lift(at, x, y);
    }, HOLD) };
  }, options);
  page.addEventListener('pointermove', (event) => {
    const [x, y] = place(event);
    if (carried === event.pointerId) on.move(x, y);
    else if (held?.id === event.pointerId && Math.hypot(x - held.x, y - held.y) > SHAKE) forget();
  }, options);
  for (const end of ['pointerup', 'pointercancel'] as const) page.addEventListener(end, (event) => {
    if (held?.id === event.pointerId) forget();
    if (carried !== event.pointerId) return;
    carried = null;
    if (end === 'pointerup') on.move(...place(event));
    on.drop(end === 'pointerup');
  }, options);
  // En Android, mantener pulsado abre un menú que interrumpiría el gesto.
  host.addEventListener('contextmenu', (event) => event.preventDefault(), options);
  return () => { forget(); stop.abort(); };
}
