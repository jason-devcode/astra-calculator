/** Fórmulas compuestas como en un libro. El aspecto está en `math.css`. */

/** Una forma con sus partes, o un texto. No sabe de HTML: así se prueba sin navegador. `from` y `to` dicen de qué parte del original sale. */
export type Box = { readonly from: number; readonly to: number } & (
  | { readonly kind: 'text' | 'upright' | 'big'; readonly text: string }
  | { readonly kind: 'row' | 'fraction' | 'power' | 'index' | 'scripts' | 'limits' | 'root' | 'cube-root' | 'over' | 'accent' | 'table' | 'cells' | 'hole'; readonly parts: readonly Box[] }
);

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
