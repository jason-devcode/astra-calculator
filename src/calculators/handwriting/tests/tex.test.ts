import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Box } from '@/ui/math';
import vocabulary from '../model/vocabulary.json';
import { isSymbol, textOf } from '../symbols';
import { boxOf, latexOf } from '../tex';
import { model } from './model';

const tokens = (text: string): string[] => text.split(' ').filter(Boolean);

/** La fórmula dibujada, en una línea: cada forma con sus partes entre paréntesis. */
const outline = (box: Box): string => {
  if (!('parts' in box)) return box.text;
  const parts = box.parts.map(outline);
  return box.kind === 'row' ? parts.join('') : `${box.kind}(${parts.join('|')})`;
};
const shape = (text: string): string => outline(boxOf(tokens(text)));

describe('el LaTeX se dibuja como se lee', () => {
  it.each([
    ['x + 1', 'x+1'], ['\\frac { a } { 2 }', 'fraction(a|2)'], ['x ^ { 2 }', 'power(x|2)'], ['a _ { n }', 'index(a|n)'], ['x _ { i } ^ { 2 }', 'scripts(x|2|i)'], ['x ^ { 2 } _ { i }', 'scripts(x|2|i)'],
    ['\\sqrt { x }', 'root(x)'], ['\\sqrt [ 3 ] { x }', 'power(|3)root(x)'], ['\\hat { x }', 'accent(x|ˆ)'], ['\\overline { a b }', 'over(ab)'], ['\\underline { a }', 'under(a)'], ['\\mathbb { R }', 'ℝ'], ['\\alpha', 'α'],
    ['[ \\begin { m a t r i x } 1 & 2 \\\\ 3 & 4 \\end { m a t r i x } ]', '[table(cells(1|2)|cells(3|4))]'],
    ['s i n x', 'name(s|i|n)x'], ['c o s ^ { 2 } x', 'power(name(c|o|s)|2)x'], ['l i m _ { n } x', 'named(name(l|i|m)|n)x'], ['l n _ { 2 } x', 'index(name(l|n)|2)x'], ['s u p _ { x } f', 'named(name(s|u|p)|x)f'],
    ['\\sum _ { n } ^ { 2 } a', 'limits(∑|2|n)a'], ['\\sum _ { n }', 'limits(∑||n)'], ['\\int _ { 0 } ^ { 1 }', 'scripts(∫|1|0)'], ['\\iint _ { S }', 'index(∬|S)'], ['f ^ { \\prime \\prime }', 'power(f|′′)'],
    ['\\frac { \\frac { 1 } { 2 } } { 3 }', 'fraction(fraction(1|2)|3)'],
  ])('%s', (text, expected) => expect(shape(text)).toBe(expected));

  it.each(['\\int', '\\iint', '\\iiint', '\\oint', '\\sum', '\\prod'])('%s es un signo grande', (sign) => {
    const { parts: [first] } = boxOf([sign, 'x']) as Extract<Box, { parts: unknown }>;
    expect(first!.kind).toBe('big');
  });

  it('todo lo que los lectores saben leer tiene dibujo: ninguno sale con su nombre', () => {
    const known = [...vocabulary.slice(4), ...model.labels.filter((label) => label !== '<junk>')].filter((label) => isSymbol(label) && label !== '\\sqrt' && label !== '\\not');
    expect(known.length).toBeGreaterThan(400);
    expect(known.filter((label) => label.startsWith('\\') && /[a-z]{2}/i.test(textOf(label)))).toEqual([]);
  });
  it('un signo tachado es un solo símbolo', () => expect(shape('a \\not < b')).toBe('a<\u0338b'));

  it('cada símbolo recuerda qué parte del texto es', () => {
    const places: number[] = [];
    const walk = (box: Box): void => { if ('parts' in box) box.parts.forEach(walk); else places.push(box.from); };
    walk(boxOf(tokens('\\frac { a } { 2 }')));
    expect(places).toEqual([2, 5]);
  });

  it('nada de lo que pueda salir del modelo lo rompe', () => fc.assert(fc.property(
    fc.array(fc.constantFrom('{', '}', '^', '_', '&', '\\\\', '\\frac', '\\sqrt', '\\hat', '\\begin', '\\end', '\\mathbb', '[', ']', 'x', '1', '+'), { maxLength: 30 }),
    (list) => { expect(() => boxOf(list)).not.toThrow(); },
  )));
});

describe('el LaTeX que se copia', () => {
  it.each([
    ['\\frac { a } { 2 }', '\\frac{a}{2}'], ['2 \\pi r', '2\\pi r'], ['\\alpha + 1', '\\alpha+1'],
    ['s i n ( x )', '\\sin(x)'], ['c o s ^ { 2 } x', '\\cos^{2}x'], ['l i m _ { n } a', '\\lim_{n}a'], ['\\int \\int _ { S } f', '\\iint_{S}f'], ['\\int \\int \\int x', '\\iiint x'], ['\\int _ { 0 } ^ { 1 } \\int _ { 0 } ^ { x } y', '\\int_{0}^{1}\\int_{0}^{x}y'], ['\\iint x', '\\iint x'],
    ['a s i n', 'asin'], ['l n x', '\\ln x'], ['1 + \\cdot \\cdot \\cdot + n', '1+\\cdots+n'], ['1 , . . . , n', '1,\\ldots,n'], ['. . . x', '\\ldots x'], ['s e n x', '\\operatorname{sen}x'],
    ['[ \\begin { m a t r i x } 1 & 2 \\\\ 3 & 4 \\end { m a t r i x } ]', '\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}'],
    ['( \\begin { m a t r i x } a \\\\ b \\end { m a t r i x } )', '\\begin{pmatrix}a\\\\b\\end{pmatrix}'],
    ['\\begin { m a t r i x } a \\end { m a t r i x }', '\\begin{matrix}a\\end{matrix}'],
  ])('%s', (text, expected) => expect(latexOf(tokens(text))).toBe(expected));
});
