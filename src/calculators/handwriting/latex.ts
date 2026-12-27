import type { Box } from '@/ui/math';
import type { Glyph, Node, Row } from './layout';
import { commandOf, FUNCTIONS, hasLimits, isBig, textOf } from './symbols';
import { glue } from './tex';

const plain = (node: Node | undefined): string => (node?.type === 'symbol' && /^[a-z]$/.test(node.label) ? node.label : '');

/** Letras seguidas que son el nombre de una función: s, i, n. La última puede llevar exponente. */
function functionAt(row: Row, at: number): string | undefined {
  return FUNCTIONS.find((name) => [...name].every((letter, i) => {
    const node = row[at + i];
    return plain(i === name.length - 1 && node?.type === 'scripts' ? node.base : node) === letter;
  }));
}

const scripts = (below: Row, above: Row): string => (below.length ? `_{${latexOf(below)}}` : '') + (above.length ? `^{${latexOf(above)}}` : '');

function nodeLatex(node: Node): string {
  switch (node.type) {
    case 'symbol': return node.label;
    case 'fraction': return `\\frac{${latexOf(node.above)}}{${latexOf(node.below)}}`;
    case 'root': return `\\sqrt{${latexOf(node.inside)}}`;
    case 'scripts': return nodeLatex(node.base) + scripts(node.below, node.above);
  }
}

export function latexOf(row: Row): string {
  const parts: string[] = [];
  for (let i = 0; i < row.length; i++) {
    const name = functionAt(row, i);
    if (name) {
      i += name.length - 1;
      const last = row[i]!;
      parts.push(`${commandOf(name)}${last.type === 'scripts' ? scripts(last.below, last.above) : ''}`);
    } else parts.push(nodeLatex(row[i]!));
  }
  return glue(parts);
}

/** La fórmula para dibujarla. `from` dice qué símbolo del lienzo es cada parte; −1 si es un conjunto. */
export function boxOf(row: Row, indexOf: (glyph: Glyph) => number): Box {
  const box = (kind: Extract<Box, { parts: unknown }>['kind'], ...parts: Box[]): Box => ({ kind, parts, from: -1, to: -1 });
  const rowBox = (nodes: Row): Box => (nodes.length ? box('row', ...nodes.map(nodeBox)) : box('hole'));
  function nodeBox(node: Node): Box {
    switch (node.type) {
      case 'symbol': {
        const at = indexOf(node.glyph);
        return { kind: isBig(node.label) ? 'big' : 'text', text: textOf(node.label), from: at, to: at };
      }
      case 'fraction': return box('fraction', rowBox(node.above), rowBox(node.below));
      case 'root': return box('root', rowBox(node.inside));
      case 'scripts': {
        const base = nodeBox(node.base);
        if (node.base.type === 'symbol' && hasLimits(node.base.label)) return box('limits', base, ...[node.above, node.below].map((part) => (part.length ? rowBox(part) : box('row'))));
        if (!node.below.length) return box('power', base, rowBox(node.above));
        if (!node.above.length) return box('index', base, rowBox(node.below));
        return box('scripts', base, rowBox(node.above), rowBox(node.below));
      }
    }
  }
  return rowBox(row);
}
