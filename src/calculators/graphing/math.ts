import type { Box } from './typeset';

/** Dibuja una fórmula con HTML corriente: MathML depende de que el sistema tenga una fuente matemática. */
export function draw(box: Box): Node {
  if (typeof box === 'string') return document.createTextNode(box);
  const element = document.createElement('span');
  element.className = `math-${box.kind}`;
  for (const part of box.parts) {
    const child = document.createElement('span');
    child.append(draw(part));
    if (typeof part === 'string') {
      // El signo de −x va pegado; el de 2 − x, no.
      if (/^[+−=·]$/.test(part) && box.parts.length > 2) child.className = 'math-operator';
      else if (/^[a-z]$/i.test(part)) child.className = 'math-variable';
    }
    element.append(child);
  }
  return element;
}
