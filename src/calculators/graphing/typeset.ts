/** Compone una fila como en un libro —fracciones, potencias, raíces— también mientras se escribe. */
import { coordinates } from './document';
import { FormulaError, parse, type Node, type Span } from './formula';

/** Una forma con sus partes, o un texto. No sabe de HTML: así se prueba sin navegador. Recuerda el trozo escrito del que sale. */
export type Box = Span & (
  | { readonly kind: 'text' | 'upright'; readonly text: string }
  | { readonly kind: 'row' | 'fraction' | 'power' | 'root' | 'cube-root' | 'hole'; readonly parts: readonly Box[] }
);
type Shape = Extract<Box, { parts: unknown }>['kind'];

/** `offset` es dónde empieza en la fila lo que se está componiendo. */
function composer(offset: number): (node: Node) => Box {
  const text = (shown: string, from: number, to: number): Box => ({ kind: 'text', text: shown, from: from + offset, to: to + offset });
  const box = (kind: Shape, { from, to }: Span, ...parts: Box[]): Box => ({ kind, parts, from: from + offset, to: to + offset });

  /** Entre signos. Si el usuario no los puso, no ocupan sitio en el texto. */
  function between(open: string, close: string, node: Node, whole: Span): Box {
    const typed = node.type === 'group' || node.type === 'bars' ? node : null;
    const inside = typed ? typed.a : node;
    return box('row', whole,
      text(open, node.from, node.from + (typed ? 1 : 0)), compose(inside), text(close, node.to - (typed?.closed ? 1 : 0), node.to));
  }

  /** La fracción, el índice y la raíz ya agrupan: ahí los paréntesis sobran. */
  const bare = (node: Node): Box => compose(node.type === 'group' ? node.a : node);

  function compose(node: Node): Box {
    switch (node.type) {
      case 'number': return text(node.text, node.from, node.to);
      case 'name': return text(node.text === 'pi' ? 'π' : node.text, node.from, node.to);
      case 'hole': return box('hole', node);
      case 'group': return between('(', ')', node, node);
      case 'bars': return between('|', '|', node, node);
      case 'root': return box('root', node, bare(node.a));
      case 'positive': return box('row', node, text('+', node.from, node.from + 1), compose(node.a));
      case 'negative': return box('row', node, text('−', node.from, node.from + 1), compose(node.a));
      case '/': return box('fraction', node, bare(node.a), bare(node.b));
      case '^': return box('power', node, compose(node.a), bare(node.b));
      case '+': case '-': case '*': {
        const { type, sign } = node;
        const shown = { '+': '+', '-': '−', '*': '·' }[type];
        return box('row', node, compose(node.a), ...(sign ? [text(shown, sign.from, sign.to)] : []), compose(node.b));
      }
      case 'call': {
        const { name, power, inverse, a, from, nameTo } = node;
        const plain = power === 1 && !inverse;
        if (name === 'sqrt' && plain) return box('root', node, bare(a));
        if (name === 'cbrt' && plain) return box('cube-root', node, bare(a));
        if (name === 'abs' && plain) return between('|', '|', a, node);
        const label: Box = { kind: 'upright', text: name, from: from + offset, to: nameTo + offset };
        const head = plain ? label : box('power', { from, to: a.from }, label, text(inverse ? '−1' : String(power), nameTo, a.from));
        return box('row', node, head, between('(', ')', a, a));
      }
    }
  }
  return compose;
}

const read = (source: string, offset: number): Box => composer(offset)(parse(source, undefined, true));

/** null si está vacía o no se entiende: entonces se muestra lo escrito. */
export function typeset(source: string): Box | null {
  if (!source.trim()) return null;
  const sides = source.split('=');
  if (sides.length > 2) return null;
  const literal = (text: string, from: number, to: number): Box => ({ kind: 'text', text, from, to });

  function side(text: string, offset: number, last: boolean): Box {
    const end = offset + text.length;
    const pair = last ? coordinates(text) : null;
    if (pair) {
      const x = offset + text.indexOf('(') + 1, comma = x + pair[0].length, close = comma + 1 + pair[1].length;
      const parts = [literal('(', x - 1, x), read(pair[0], x), literal(',\u2009', comma, comma + 1), read(pair[1], comma + 1), literal(')', close, close + 1)];
      return { kind: 'row', parts, from: offset, to: end };
    }
    return /^\s*[A-Z]\s*$/.test(text) ? literal(text.trim(), offset + text.search(/\S/), offset + text.trimEnd().length) : read(text, offset);
  }

  try {
    const [left, right] = sides as [string, string?];
    const equals = left.length;
    const parts = right === undefined ? [side(left, 0, true)] : [side(left, 0, false), literal('=', equals, equals + 1), side(right, equals + 1, true)];
    return { kind: 'row', parts, from: 0, to: source.length };
  } catch (error) {
    if (error instanceof FormulaError) return null;
    throw error;
  }
}
