import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { erase, step, stops, type, wholeParts, type Edit } from '../edit';
import { typeset } from '../typeset';

/** `‸` es el cursor; dos, una selección. */
const read = (shown: string): Edit => {
  const [a, b = '', c] = shown.split('‸');
  return c === undefined ? { text: a + b, start: a!.length, end: a!.length } : { text: a + b + c, start: a!.length, end: a!.length + b.length };
};
const show = ({ text, start }: Edit): string => `${text.slice(0, start)}‸${text.slice(start)}`;
const press = (from: string, ...keys: string[]): string => show(keys.reduce((edit, key) => type(edit, key, typeset(edit.text)), read(from)));
const backspace = (from: string): string => show(erase(read(from), typeset(read(from).text)));

describe('escribir', () => {
  it('una función se abre con su paréntesis y el cursor dentro', () => {
    expect(press('2‸+1', 'sin(_)')).toBe('2sin(‸)+1');
    expect(press('‸', '(_)', 'x', '+', '1', ')', '/(_)', '2', ')', '+', 'x')).toBe('(x+1)/(2)+x‸');
  });
  it('lo seleccionado se envuelve, se sustituye o pasa a ser numerador o base', () => {
    expect(press('1+‸x+2‸*3', '√(_)')).toBe('1+√(x+2)‸*3');
    expect(press('1+‸x+2‸*3', '7')).toBe('1+7‸*3');
    expect(press('1+‸x+2‸', '/(_)')).toBe('1+(x+2)/(‸)');
    expect(press('‸x+2‸*3', '^(_)', '2')).toBe('(x+2)^(2‸)*3');
  });
  it('elevar una fracción recién acabada la eleva entera, no solo su denominador', () => {
    expect(press('3+1/(x)‸', '^(_)')).toBe('3+(1/(x))^(‸)');
    expect(press('x^(2)‸', '^(_)')).toBe('(x^(2))^(‸)');
    expect(press('1/(x‸)', '^(_)')).toBe('1/(x^(‸))');
  });
  it('un cierre que no cierra nada no se escribe', () => expect(press('x‸', ')')).toBe('x‸'));
});

describe('mover el cursor', () => {
  it('salta lo que la fórmula no dibuja', () => {
    expect(stops('(x+1)/(2)+x', typeset('(x+1)/(2)+x'))).toEqual([0, 1, 2, 3, 4, 7, 8, 9, 10, 11]);
    expect(stops('x^(2)', typeset('x^(2)'))).toEqual([0, 1, 3, 4, 5]);
    expect(stops('sqrt(x)', typeset('sqrt(x)'))).toEqual([0, 5, 6, 7]);
    expect(stops('sin(x)', typeset('sin(x)'))).toEqual([0, 3, 4, 5, 6]);
    expect(stops('1/()', typeset('1/()'))).toEqual([0, 1, 3, 4]);
  });
  it('una selección se deshace por el lado al que se va', () => {
    expect(show(step(read('1‸2‸3'), -1, null))).toBe('1‸23');
    expect(show(step(read('1‸2‸3'), 1, null))).toBe('12‸3');
  });
});

describe('seleccionar', () => {
  const select = (text: string, a: number, b: number) => text.slice(...wholeParts(typeset(text), a, b));
  it.each([
    ['1+2+3', 2, 5, '2+3'], ['1+2+3', 4, 1, '+2+'], ['(x+1)/(2)+x', 1, 3, 'x+'], ['(x+1)/(2)+x', 2, 8, '(x+1)/(2)'], ['(x+1)/(2)+x', 8, 11, '(x+1)/(2)+x'],
    ['5+x^(23)', 0, 6, '5+x^(23)'], ['5+x^(23)', 5, 6, '2'], ['2sin(x+1)', 0, 6, '2sin(x+1)'], ['2sin(x+1)', 5, 8, 'x+1'], ['√(x)+1', 2, 5, '√(x)+'],
  ])('%s de %i a %i → %s', (text, a, b, expected) => expect(select(text, a, b)).toBe(expected));
});

describe('borrar', () => {
  it.each([
    ['x+1‸', 'x+‸'], ['‸x', '‸x'], ['a‸bc‸d', 'a‸d'], ['2sin(‸)+1', '2‸+1'], ['xsin(‸)', 'x‸'], ['x^(‸)', 'x‸'], ['1/(‸)', '1‸'], ['2√(‸)', '2‸'], ['(‸)', '‸'], ['|‸|', '‸'],
    ['sin‸(x)', '‸(x)'], ['sin(‸x)', '‸x'], ['2(‸x+1)', '2‸x+1'], ['1/2‸', '1/‸'], ['1/‸2', '1‸2'], ['2pi‸', '2‸'], ['sin^-1‸(x)', 'sin‸(x)'],
    ['1/(‸2)', '1‸(2)'], ['x^(‸2)', 'x‸(2)'], ['√(‸x)', '‸(x)'], // quita la forma y deja lo de dentro
    ['1/(2)‸', '1/(2‸)'], ['sin(x)‸', 'sin(x‸)'], ['(‸x+1)/2', '‸(x+1)/2'], // no hay nada propio que borrar: el cursor entra o sale
  ])('en %s deja %s', (from, to) => expect(backspace(from)).toBe(to));
});

describe('borrar por partes: primero lo de dentro, luego queda el hueco y al final se va la forma', () => {
  const erasing = (from: string, times: number): string[] => {
    const seen: string[] = [];
    let edit = read(from);
    for (let i = 0; i < times; i++) {
      edit = erase(edit, typeset(edit.text));
      seen.push(show(edit));
    }
    return seen;
  };
  it.each([
    ['exponente', '5+x^(2a‸)', ['5+x^(2‸)', '5+x^(‸)', '5+x‸']],
    ['exponente sin paréntesis', 'x^2‸', ['x^‸', 'x‸']],
    ['denominador', '1/(2x‸)', ['1/(2‸)', '1/(‸)', '1‸']],
    ['numerador', '3+(x‸)/(2)', ['3+(‸)/(2)', '3+‸(2)']],
    ['numerador sin paréntesis', '3+x‸/(2)', ['3+‸/(2)', '3+‸(2)']],
    ['logaritmo', '2ln(5‸)', ['2ln(‸)', '2‸']],
    ['seno', 'x+sin(x‸)', ['x+sin(‸)', 'x+‸']],
    ['raíz', '2√(x‸)', ['2√(‸)', '2‸']],
    ['raíz cúbica', '2cbrt(x‸)', ['2cbrt(‸)', '2‸']],
    ['valor absoluto', '2|x‸|', ['2|‸|', '2‸']],
    ['seno al cuadrado', 'sin^2(x‸)', ['sin^2(‸)', '‸']],
  ])('%s', (_, from, expected) => {
    expect(erasing(from, expected.length)).toEqual(expected);
  });
  it('en el hueco se escribe un valor nuevo', () => expect(press(backspace('5+x^(2‸)'), '7', '+', 'sin(_)')).toBe('5+x^(7+sin(‸))'));
  it('la tecla x² deja un exponente que se puede editar', () => {
    expect(press('x‸', '^(2)_')).toBe('x^(2)‸');
    expect(erasing('x^(2)‸', 3)).toEqual(['x^(2‸)', 'x^(‸)', 'x‸']);
    expect(press('1/(x)‸', '^(2)_', '+')).toBe('(1/(x))^(2)+‸');
  });
});

it('con las teclas no se puede llegar a una fórmula que no se componga, y borrando se vacía', () => {
  const key = fc.constantFrom('x', '2', '+', '-', '*', 'sin(_)', '√(_)', '^(_)', '/(_)', '(_)', '|_|', ')', '²', '^(2)_', '←', '→', '⌫', '⇧←');
  return fc.assert(fc.property(fc.array(key, { maxLength: 25 }), (keys) => {
    let edit: Edit = { text: '', start: 0, end: 0 };
    for (const each of keys) {
      const box = typeset(edit.text);
      if (each === '⌫') edit = erase(edit, box);
      else if (each === '←' || each === '→') edit = step(edit, each === '←' ? -1 : 1, box);
      else if (each === '⇧←') {
        const [start, end] = wholeParts(box, edit.end, step({ ...edit, end: edit.start }, -1, box).start);
        edit = { ...edit, start, end };
      } else edit = type(edit, each, box);
      if (edit.text.trim()) expect(typeset(edit.text), edit.text).not.toBeNull();
      expect(edit.start).toBeGreaterThanOrEqual(0);
      expect(edit.end).toBeLessThanOrEqual(edit.text.length);
    }
    edit = { text: edit.text, start: edit.text.length, end: edit.text.length };
    for (let i = 0; i < 300 && edit.text; i++) edit = erase(edit, typeset(edit.text));
    expect(edit.text).toBe('');
  }), { numRuns: 1000 });
});
