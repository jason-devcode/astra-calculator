import { describe, expect, it } from 'vitest';
import { closeParen, equals, evaluate, idle, openParen, placeOperand, pushOperator, TOKEN_LIMIT, type Algebra, type Flow } from './flow';

// Álgebra de juguete sobre texto: el resultado enseña en qué orden se agrupó.
const math: Algebra<string> = {
  precedence: (id) => ({ '+': 1, '*': 2 })[id]!,
  apply: (id, a, b) => `(${a}${id}${b})`,
};
const type = (keys: string): Flow<string> => [...keys].reduce<Flow<string>>((flow, key) => {
  if (key === '(') return openParen(flow, '0');
  if (key === ')') return closeParen(flow, math);
  if (key === '=') return equals(flow, math).flow;
  if (key === '+' || key === '*') return pushOperator(flow, key, math);
  return placeOperand(flow, key, 'typing');
}, idle('0'));

describe('orden de evaluación', () => {
  it.each([
    ['a+b*c=', '(a+(b*c))'],
    ['a*b+c=', '((a*b)+c)'],
    ['a+b+c=', '((a+b)+c)'],
    ['(a+b)*c=', '((a+b)*c)'],
    ['((a+b)*(c+d=', '((a+b)*(c+d))'],
  ])('%s', (keys, expected) => expect(type(keys).value).toBe(expected));
});

describe('flujo', () => {
  it('muestra lo que ya se puede calcular', () => {
    expect(type('a+b+').value).toBe('(a+b)');
    expect(type('a+b*').value).toBe('b');
  });
  it('un operador seguido de otro lo corrige', () => expect(type('a+*b=').value).toBe('(a*b)'));
  it('= repite la última operación, salvo que acabara en paréntesis', () => {
    expect(type('a+b==').value).toBe('((a+b)+b)');
    expect(type('(a+b)==').value).toBe('(a+b)');
  });
  it('escribir tras un paréntesis cerrado sustituye al grupo', () => expect(type('a*(b+c)d=').value).toBe('(a*d)'));
  it('cerrar sin haber abierto no hace nada', () => {
    const flow = type('a');
    expect(closeParen(flow, math)).toBe(flow);
  });
  it('solo hay cuenta terminada si había algo que calcular', () => {
    expect(equals(type('a'), math).done).toBeNull();
    expect(equals(type('a+b'), math).done).toHaveLength(3);
  });
  it('conserva la nota de cada operando', () => {
    const noted = placeOperand(idle('0') as Flow<string, string>, 'x', 'result', 'raíz de y');
    expect(pushOperator(noted, '+', math).tokens[0]).toEqual({ type: 'number', value: 'x', note: 'raíz de y' });
    expect(placeOperand(noted, 'z').note).toBeUndefined();
  });
  it('limita el tamaño de la expresión', () => {
    expect(() => type('a+'.repeat(TOKEN_LIMIT))).toThrow('tooLong');
  });
});

it('una expresión vacía no tiene valor', () => expect(evaluate([], math)).toBeUndefined());
