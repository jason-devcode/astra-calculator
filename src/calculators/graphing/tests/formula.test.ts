import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compile, FormulaError } from '../formula';

const at = (text: string, x = 0): number => compile(text).formula(x, 0);
const failure = (text: string) => {
  try {
    compile(text);
  } catch (error) {
    if (error instanceof FormulaError) return [error.code, error.name];
    throw error;
  }
  return null;
};

describe('leer funciones', () => {
  // Valores calculados aparte, con bc -l.
  it.each([
    ['2+3*4', 0, 14], ['(2+3)*4', 0, 20], ['8/4/2', 0, 1], ['2^3^2', 0, 512], ['-x^2', 3, -9], ['(-x)^2', 3, 9], ['2^-1', 0, 0.5], ['--3', 0, 3],
    ['2x', 5, 10], ['2x^2', 3, 18], ['(x+1)(x-1)', 4, 15], ['x(x+1)', 4, 20], ['1/2x', 4, 2], ['3 x', 2, 6], ['xx', 3, 9],
    ['sin(1)', 0, 0.8414709848078965], ['ln(2)', 0, 0.6931471805599453], ['log(1000)', 0, 3], ['sqrt(2)', 0, 1.4142135623730951], ['exp(1)', 0, 2.718281828459045],
    ['atan(1)*4', 0, 3.141592653589793], ['cosh(1)', 0, 1.5430806348152437], ['cbrt(x)', -27, -3], ['abs(x)', -2.5, 2.5],
    ['2pi', 0, 6.283185307179586], ['πx', 2, 6.283185307179586], ['e^x', 1, 2.718281828459045],
    ['sin x', 1, 0.8414709848078965], ['sin 2x', 0.5, 0.8414709848078965], ['2sin(x)cos(x)', 0.5, 0.8414709848078965], ['xsin(x)', 1, 0.8414709848078965],
    ['sin x cos x', 0.5, 0.42073549240394825], ['sin(x)^2', 1, 0.7080734182735712], ['sin^2(x)', 1, 0.7080734182735712], ['sin²x', 1, 0.7080734182735712],
    ['√(x)', 9, 3], ['√x+1', 9, 4], ['√4x', 5, 10], ['x²+x³', 2, 12], ['6×7÷2−1', 0, 20], ['1.5+1,5', 0, 3], ['.5x', 4, 2],
    ['2X', 3, 6], ['|x-5|', 2, 3], ['2|x|+1', -3, 7], ['|(|x|-5)|', -2, 3], ['sin^-1(1)', 0, 1.5707963267948966], ['arctan(1)', 0, 0.7853981633974483], ['sen(1)', 0, 0.8414709848078965], ['tg(1)', 0, 1.5574077246549023],
  ])('%s con x=%s da %s', (text, x, expected) => {
    expect(at(text, x)).toBeCloseTo(expected, 13);
  });

  it('fuera del dominio no hay valor', () => {
    expect(at('sqrt(x)', -1)).toBeNaN();
    expect(at('ln(x)', -1)).toBeNaN();
    expect(at('1/x', 0)).toBe(Infinity);
  });
});

describe('errores que se pueden explicar', () => {
  it.each([
    ['2+', ['incomplete', '']], ['(x+1', ['incomplete', '']], ['sin', ['incomplete', '']],
    ['x+1)', ['unexpected', ')']], ['2**3', ['unexpected', '*']], ['x $ 2', ['unexpected', '$']], ['()', ['incomplete', '']], ['sin()+1', ['incomplete', '']], ['||', ['incomplete', '']], ['1.2.3', ['unexpected', '.3']],
    ['2+foo', ['unknown', 'foo']], ['x+z', ['unknown', 'z']], ['2ax', ['unknown', 'a']], ['|x', ['incomplete', '']], ['x=2', ['unexpected', '=']], ['constructor', ['unknown', 'constructor']],
  ])('%s', (text, expected) => {
    expect(failure(text)).toEqual(expected);
  });
});

it('ningún texto rompe el lector: o da una función o un error propio', () => {
  const piece = fc.constantFrom('x', '2', '.', ',', '+', '-', '*', '/', '^', '(', ')', 'sin', 'sqrt', '√', '²', 'pi', 'e', '=', 'y', ' ', '$', 'ñ', '1e5');
  return fc.assert(fc.property(fc.array(piece, { maxLength: 30 }), (pieces) => {
    const text = pieces.join('');
    if (failure(text) === null) expect(typeof at(text, 0.7)).toBe('number');
  }), { numRuns: 1000 });
});

it('coincide con JavaScript en expresiones al azar', () => {
  const tree = fc.letrec<{ node: [string, string] }>((tie) => ({
    node: fc.oneof(
      { maxDepth: 5 },
      fc.constant<[string, string]>(['x', 'x']),
      fc.integer({ min: 1, max: 9 }).map<[string, string]>((n) => [String(n), String(n)]),
      fc.tuple(tie('node'), fc.constantFrom('+', '-', '*', '/'), tie('node')).map<[string, string]>(([a, op, b]) => [`(${a[0]}${op}${b[0]})`, `(${a[1]}${op}${b[1]})`]),
      tie('node').map<[string, string]>((a) => [`-(${a[0]})`, `(-(${a[1]}))`]),
      tie('node').map<[string, string]>((a) => [`cos(${a[0]})`, `Math.cos(${a[1]})`]),
      tie('node').map<[string, string]>((a) => [`(${a[0]})^2`, `((${a[1]})**2)`]),
    ),
  })).node;
  return fc.assert(fc.property(tree, fc.double({ min: -10, max: 10, noNaN: true }), ([ours, theirs], x) => {
    expect(at(ours, x)).toEqual(new Function('x', `return ${theirs}`)(x));
  }), { numRuns: 500 });
});

it('usa lo que definen otras filas', () => {
  const lookup = (name: string) => ({ a: 3, b: 4, f: (x: number) => x * x })[name];
  expect(compile('ab', lookup).formula(0, 0)).toBe(12);
  expect(compile('a f(x+1) + b', lookup).formula(1, 0)).toBe(16);
  expect(compile('asin(1)', lookup).formula(0, 0)).toBeCloseTo(Math.PI / 2, 14); // no es a · sin
  expect(compile('x² + y²')).toMatchObject({ usesX: true, usesY: true });
});
