import { describe, expect, it } from 'vitest';
import { erase, step, type, type Edit } from '../edit';
import { typeset } from '../typeset';

/** `|` es el cursor; dos, una selección. */
const read = (shown: string): Edit => {
  const [a, b = '', c] = shown.split('‸');
  return c === undefined ? { text: a + b, start: a!.length, end: a!.length } : { text: a + b + c, start: a!.length, end: a!.length + b.length };
};
const show = ({ text, start }: Edit): string => `${text.slice(0, start)}‸${text.slice(start)}`;
const press = (from: string, ...keys: string[]): string => show(keys.reduce((edit, key) => type(edit, key), read(from)));

describe('teclado de fórmulas', () => {
  it('una función se abre con su paréntesis y el cursor dentro', () => {
    expect(press('2‸+1', 'sin(_)')).toBe('2sin(‸)+1');
    expect(press('‸', '(_)', 'x', '+', '1', ')', '/(_)', '2', ')', '+', 'x')).toBe('(x+1)/(2)+x‸');
  });
  it('envuelve lo seleccionado', () => expect(press('1+‸x+2‸*3', '√(_)')).toBe('1+√(x+2)‸*3'));
  it('sustituye lo seleccionado', () => expect(press('1+‸x+2‸*3', '7')).toBe('1+7‸*3'));
  it.each([
    ['x+1‸', 'x+‸'], ['‸x', '‸x'], ['a‸bc‸d', 'a‸d'], ['2sin(‸)+1', '2‸+1'], ['x^(‸)', 'x‸'], ['1/(‸)', '1‸'], ['(‸)', '‸'], ['|‸|', '‸'], ['sin(x‸)', 'sin(‸)'],
  ])('borrar en %s deja %s', (from, to) => expect(show(erase(read(from)))).toBe(to));
  it('las flechas no se salen del texto y deshacen la selección por su lado', () => {
    expect([step(read('‸ab'), -1), step(read('ab‸'), 1), step(read('a‸b'), 1), step(read('a‸bc‸d'), -1), step(read('a‸bc‸d'), 1)].map(show)).toEqual(['‸ab', 'ab‸', 'ab‸', 'a‸bcd', 'abc‸d']);
  });
  it('con cada tecla la fórmula se puede componer, aunque quede un hueco', () => {
    for (const key of ['sin(_)', '√(_)', '^(_)', '|_|', '(_)', '/(_)']) expect(typeset(type(read('x‸'), key).text), key).not.toBeNull();
  });
});
