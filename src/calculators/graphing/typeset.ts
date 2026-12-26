/** Compone una fila como en un libro —fracciones, potencias, raíces— también mientras se escribe. */
import { coordinates } from './document';
import { FormulaError, parse, type Node } from './formula';

/** Texto, o una forma con sus partes. No sabe de HTML: así se prueba sin navegador. */
export type Box =
  | string
  | { readonly kind: 'row' | 'fraction' | 'power' | 'root' | 'cube-root' | 'upright' | 'hole'; readonly parts: readonly Box[] };

const box = (kind: Exclude<Box, string>['kind'], ...parts: Box[]): Box => ({ kind, parts });
const row = (...parts: Box[]): Box => box('row', ...parts);

/** La fracción, el índice y la raíz ya agrupan: ahí los paréntesis sobran. */
const bare = (node: Node): Box => compose(node.type === 'group' ? node.a : node);

function compose(node: Node): Box {
  switch (node.type) {
    case 'number': return node.text;
    case 'name': return node.text === 'pi' ? 'π' : node.text;
    case 'hole': return box('hole');
    case 'group': return row('(', compose(node.a), ')');
    case 'bars': return row('|', compose(node.a), '|');
    case 'root': return box('root', bare(node.a));
    case 'negative': return row('−', compose(node.a));
    case '+': return row(compose(node.a), '+', compose(node.b));
    case '-': return row(compose(node.a), '−', compose(node.b));
    case '/': return box('fraction', bare(node.a), bare(node.b));
    case '^': return box('power', compose(node.a), bare(node.b));
    case '*': return node.implicit ? row(compose(node.a), compose(node.b)) : row(compose(node.a), '·', compose(node.b));
    case 'call': {
      const { name, power, inverse, a } = node;
      const index = inverse ? '−1' : power === 1 ? '' : String(power);
      const raise = (base: Box): Box => (index ? box('power', base, index) : base);
      if (name === 'sqrt' && !index) return box('root', bare(a));
      if (name === 'cbrt' && !index) return box('cube-root', bare(a));
      if (name === 'abs' && !index) return row('|', bare(a), '|');
      return row(raise(box('upright', name)), '(', bare(a), ')');
    }
  }
}

const read = (text: string): Box => compose(parse(text, undefined, true));

/** null si está vacía o no se entiende: entonces se muestra lo escrito. */
export function typeset(text: string): Box | null {
  if (!text.trim()) return null;
  const sides = text.split('=');
  if (sides.length > 2) return null;
  try {
    return row(...sides.flatMap((side, i) => {
      const point = i === sides.length - 1 ? coordinates(side) : null;
      const shown = point ? row('(', read(point[0]), ',\u2009', read(point[1]), ')') : /^\s*[A-Z]\s*$/.test(side) ? side.trim() : read(side);
      return i > 0 ? ['=', shown] : [shown];
    }));
  } catch (error) {
    if (error instanceof FormulaError) return null;
    throw error;
  }
}
