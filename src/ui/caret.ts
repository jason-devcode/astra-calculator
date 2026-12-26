/**
 * Cursor dentro del número de la pantalla. Se mide en cifras a su derecha, sin contar los
 * separadores de miles o grupos: así no se mueve cuando estos cambian al escribir.
 */
import type { Dispose } from '@/core/contracts';
import { isEditing } from './hyper';

const isSeparator = (char: string, thousands: string): boolean => char === ' ' || char === thousands;

export const countAfter = (text: string, thousands: string): number =>
  [...text].filter((char) => !isSeparator(char, thousands)).length;

/** Parte el texto por el cursor. */
export function splitAtCaret(text: string, after: number, thousands: string): readonly [before: string, after: string] {
  let index = text.length;
  for (let left = after; left > 0 && index > 0; ) {
    index--;
    if (!isSeparator(text[index]!, thousands)) left--;
  }
  return [text.slice(0, index), text.slice(index)];
}

/** Posición del texto de `element` más cercana a un punto. */
function indexAt(element: Element, x: number, y: number): number {
  const range = document.createRange();
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let best = { distance: Infinity, index: 0 };
  let offset = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const { length } = node.textContent!;
    for (let i = 0; i < length; i++) {
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const box = range.getBoundingClientRect();
      const row = Math.max(box.top - y, y - box.bottom, 0) * 1000; // primero la línea, luego la columna
      for (const [edge, index] of [[box.left, offset + i], [box.right, offset + i + 1]] as const) {
        const distance = row + Math.abs(edge - x);
        if (distance < best.distance) best = { distance, index };
      }
    }
    offset += length;
  }
  return best.index;
}

/** Pulsar entre dos cifras, flechas, Inicio y Fin. `place` recibe las cifras a la derecha; `current` devuelve las actuales. */
export function bindCaret(root: HTMLElement, options: { thousands(): string; current(): number; place(after: number): void }): Dispose {
  const stop = new AbortController();
  const number = root.querySelector<HTMLElement>('.calc-number')!;
  const MARGIN = 24; // se puede fallar por poco: con el dedo no se acierta al píxel

  root.querySelector('.calc-display')!.addEventListener('click', (event) => {
    if (!(event instanceof MouseEvent) || getSelection()?.toString()) return; // estaba seleccionando para copiar
    const box = number.getBoundingClientRect();
    if (event.clientX < box.left - MARGIN || event.clientY < box.top || event.clientY > box.bottom) return;
    const text = number.textContent!;
    options.place(countAfter(text.slice(indexAt(number, event.clientX, event.clientY)), options.thousands()));
  }, stop);

  const moves: Record<string, () => number> = {
    ArrowLeft: () => options.current() + 1,
    ArrowRight: () => options.current() - 1,
    Home: () => Infinity,
    End: () => 0,
  };
  document.addEventListener('keydown', (event) => {
    const move = moves[event.key];
    if (!move || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || isEditing() || document.querySelector(':popover-open:not(.toast)')) return;
    event.preventDefault();
    options.place(move());
  }, stop);

  return () => stop.abort();
}
