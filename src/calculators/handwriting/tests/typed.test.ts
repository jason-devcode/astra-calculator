import { describe, expect, it } from 'vitest';
import type { Box } from '@/ui/math';
import { fromText } from '../reading';
import { boxOf, latexOf } from '../tex';
import { tokensOf } from '../typed';

/** La forma de una fórmula, sin decir de qué trozo sale cada parte. */
const shape = (box: Box): string => ('parts' in box ? `${box.kind}(${box.parts.map(shape).join('|')})` : box.text);
const drawn = (text: string): string => shape(boxOf(tokensOf(text)));

describe('LaTeX escrito a mano', () => {
  it.each([
    [String.raw`\frac12`, 'row(fraction(row(1)|row(2)))'],
    [String.raw`x\sin y`, 'row(x|name(s|i|n)|y)'],
    [String.raw`\operatorname{sen}^2 x`, 'row(power(name(s|e|n)|row(2))|x)'],
    [String.raw`\lim_{x\to0}f`, 'row(named(name(l|i|m)|row(x|→|0))|f)'],
    [String.raw`a\leq b`, 'row(a|≤|b)'],
    [String.raw`\left(\dfrac{a}{b}\right)`, 'row((|fraction(row(a)|row(b))|))'],
    [String.raw`\begin{pmatrix}a&b\\c&d\end{pmatrix}`, 'row((|table(cells(row(a)|row(b))|cells(row(c)|row(d)))|))'],
    ["f''(x)", 'row(power(f|row(′|′))|(|x|))'],
    [String.raw`1+\cdots+n`, 'row(1|+|·|·|·|+|n)'],
  ])('%s', (text, expected) => expect(drawn(text)).toBe(expected));

  it('lo que la app copia, pegado aquí, se dibuja igual', () => {
    const formulas = ['\\frac { d y } { d x } = s i n ^ { 2 } x', '\\int _ { 0 } ^ { \\infty } e ^ { - x } d x', '[ \\begin { m a t r i x } 1 & 2 \\\\ 3 & 4 \\end { m a t r i x } ]', '\\sqrt [ 3 ] { x + 1 } \\le \\hat { y }', 'x \\in \\mathbb { R }', 'l i m _ { n \\rightarrow \\infty } a _ { n }', '\\sum _ { k = 1 } ^ { n } k'];
    for (const formula of formulas) {
      const tokens = formula.split(' ');
      expect(drawn(latexOf(tokens)), formula).toBe(shape(boxOf(tokens)));
    }
  });
  it('mal escrito, se dibuja lo que haya', () => {
    for (const text of ['\\frac{1', '}{', '\\', '^', '\\begin{pmatrix}1&', '\\foo x', '_{']) expect(() => fromText(text).box, text).not.toThrow();
  });
  it('se copia tal cual', () => expect(fromText(' \\tfrac{1}{2} ').latex).toBe('\\tfrac{1}{2}'));
});
