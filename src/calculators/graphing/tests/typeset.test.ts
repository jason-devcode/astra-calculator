import { describe, expect, it } from 'vitest';
import { typeset, type Box } from '../typeset';

/** Las cajas como LaTeX, para leer los tests de un vistazo. */
const latex = (box: Box): string => {
  if (typeof box === 'string') return box;
  const [a = '', b = ''] = box.parts.map(latex);
  switch (box.kind) {
    case 'row': return box.parts.map(latex).join('');
    case 'fraction': return `\\frac{${a}}{${b}}`;
    case 'power': return `${a}^{${b}}`;
    case 'root': return `\\sqrt{${a}}`;
    case 'cube-root': return `\\sqrt[3]{${a}}`;
    case 'upright': return `\\${a}`;
    case 'hole': return '□';
  }
};
const show = (text: string): string | null => {
  const box = typeset(text);
  return box && latex(box);
};

describe('una expresión se ve como en un libro', () => {
  it.each([
    ['1/2', '\\frac{1}{2}'], ['(x+1)/(x-1)', '\\frac{x+1}{x−1}'], ['1/2x', '\\frac{1}{2}x'], ['1/(2x)', '\\frac{1}{2x}'], ['x/2/3', '\\frac{\\frac{x}{2}}{3}'],
    ['x^2', 'x^{2}'], ['x²', 'x^{2}'], ['x^(n+1)', 'x^{n+1}'], ['e^(x+1)', 'e^{x+1}'], ['2^3^2', '2^{3^{2}}'], ['(x+1)^2', '(x+1)^{2}'], ['x^-1', 'x^{−1}'],
    ['sqrt(x+1)', '\\sqrt{x+1}'], ['√x', '\\sqrt{x}'], ['√4x', '\\sqrt{4}x'], ['cbrt(x)', '\\sqrt[3]{x}'], ['abs(x)', '|x|'], ['|x-2|', '|x−2|'],
    ['sin(x)', '\\sin(x)'], ['sin 2x', '\\sin(2x)'], ['sin^2(x)', '\\sin^{2}(x)'], ['sin^-1(x)', '\\sin^{−1}(x)'], ['sin(x)^2', '\\sin(x)^{2}'],
    ['2*3', '2·3'], ['2x', '2x'], ['x*y', 'x·y'], ['pi', 'π'], ['-x^2+3', '−x^{2}+3'], ['x-(2-x)', 'x−(2−x)'], ['1,5x', '1,5x'],
  ])('%s → %s', (text, expected) => expect(show(text)).toBe(expected));
});

describe('una fila entera', () => {
  it.each([
    ['f(x) = x^2', 'f(x)=x^{2}'], ['y = 1/x', 'y=\\frac{1}{x}'], ['x^2 + y^2 = 9', 'x^{2}+y^{2}=9'], ['a = 2', 'a=2'], ['a x + b', 'ax+b'],
    ['(1, 2)', '(1,\u20092)'], ['A = (1/2, -3)', 'A=(\\frac{1}{2},\u2009−3)'],
  ])('%s → %s', (text, expected) => expect(show(text)).toBe(expected));
});

describe('se compone mientras se escribe', () => {
  it('cada paso de una función tiene su forma, con un hueco donde falta algo', () => {
    const steps = ['1', '1/', '1/(', '1/(x', '1/(x^', '1/(x^2', '1/(x^2+', '1/(x^2+1', '1/(x^2+1)'];
    expect(steps.map(show)).toEqual(['1', '\\frac{1}{□}', '\\frac{1}{□}', '\\frac{1}{x}', '\\frac{1}{x^{□}}', '\\frac{1}{x^{2}}', '\\frac{1}{x^{2}+□}', '\\frac{1}{x^{2}+1}', '\\frac{1}{x^{2}+1}']);
    expect(['sq', 'sqrt', 'sqrt(', 'sqrt(x'].map(show)).toEqual(['sq', '\\sqrt{□}', '\\sqrt{□}', '\\sqrt{x}']);
    expect(['si', 'sin', 'sin('].map(show)).toEqual(['si', '\\sin(□)', '\\sin(□)']);
    expect(['f', 'f(', 'f(x', 'f(x)', 'f(x)='].map(show)).toEqual(['f', 'f(□)', 'f(x)', 'f(x)', 'f(x)=□']);
  });
  it('lo que no tiene arreglo se deja como está escrito', () => {
    for (const text of ['x+)', '2 $ 3', 'x = 1 = 2', '1.2.3', '']) expect(show(text), text).toBeNull();
  });
});
