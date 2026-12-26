import type { Box } from './typeset';

const spanOf = ({ dataset }: HTMLElement): { from: number; to: number } => ({ from: Number(dataset['from']), to: Number(dataset['to']) });

/** Dibuja una fórmula con HTML corriente: MathML depende de que el sistema tenga una fuente matemática. */
export function draw(box: Box): HTMLElement {
  const element = document.createElement('span');
  element.className = `math-${box.kind}`;
  Object.assign(element.dataset, { from: box.from, to: box.to });
  if (!('parts' in box)) {
    element.textContent = box.text;
    if (/^[a-z]$/i.test(box.text)) element.classList.add('math-variable');
    return element;
  }
  for (const part of box.parts) {
    const child = document.createElement('span');
    child.append(draw(part));
    // El signo de −x va pegado; el de 2 − x, no.
    if (part.kind === 'text' && /^[+−=·]$/.test(part.text) && box.parts.length > 2) child.className = 'math-operator';
    element.append(child);
  }
  return element;
}

/** Posición del texto que corresponde a un punto de la ventana: la parte más cercana, y en ella el lado más cercano. */
export function indexAt(element: HTMLElement, x: number, y: number): number {
  const { from, to } = spanOf(element);
  const { left, right, width } = element.getBoundingClientRect();
  const parts = [...element.querySelectorAll<HTMLElement>(':scope > span > [data-from]')];
  if (x <= left) return from;
  if (x >= right) return to;
  if (parts.length === 0) return from + Math.round(((x - left) / width) * (to - from));
  const distance = (part: HTMLElement): number => {
    const box = part.getBoundingClientRect();
    return Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
  };
  return indexAt(parts.reduce((best, part) => (distance(part) < distance(best) ? part : best)), x, y);
}

/** Dónde pintar el cursor para una posición del texto: la parte más pequeña que empieza, acaba o pasa por ella. */
export function caretAt(root: HTMLElement, index: number): { x: number; top: number; height: number } | null {
  let best: { element: HTMLElement; score: number } | undefined;
  for (const element of root.querySelectorAll<HTMLElement>('[data-from]')) {
    const { from, to } = spanOf(element);
    if (index < from || index > to) continue;
    const leaf = !element.querySelector('[data-from]');
    const edge = index === to || index === from;
    if (!edge && !leaf) continue;
    // Tras escribir algo el cursor queda pegado a ello, no a lo siguiente. Un signo que no está en el texto cuenta poco.
    const score = (to - from) * 4 + (index === to ? 0 : 1) + (from === to && !element.matches('.math-hole') ? 1e6 : 0);
    if (!best || score < best.score) best = { element, score };
  }
  if (!best) return null;
  const { from, to } = spanOf(best.element);
  const { left, width, top, height } = best.element.getBoundingClientRect();
  return { x: left + (to > from ? ((index - from) / (to - from)) * width : 0), top, height };
}
