import { add, div, mul, negate, ONE, sqrt, sub } from './decimal';
import type { BinaryOperation, UnaryOperation } from './decimal-engine';

const unary = (op: Omit<UnaryOperation, 'arity'>): UnaryOperation => ({ ...op, arity: 1 });
const binary = (op: Omit<BinaryOperation, 'arity'>): BinaryOperation => ({ ...op, arity: 2 });

/** Operaciones que comparten las calculadoras de decimales. Sus nombres están en `src/ui/i18n/`. */
export const basic = {
  add: binary({ id: 'add', label: '+', keys: ['+'], precedence: 2, apply: add }),
  sub: binary({ id: 'sub', label: '−', keys: ['-'], precedence: 2, apply: sub }),
  mul: binary({ id: 'mul', label: '×', keys: ['*'], precedence: 3, apply: mul }),
  div: binary({ id: 'div', label: '÷', keys: ['/'], precedence: 3, apply: div }),
  neg: unary({ id: 'neg', label: '±', keys: ['F9'], write: (x) => `−(${x})`, apply: negate }),
  square: unary({ id: 'square', label: 'x²', keys: ['q'], write: (x) => `(${x})²`, apply: (x) => mul(x, x) }),
  sqrt: unary({ id: 'sqrt', label: '√', keys: ['@'], apply: sqrt }),
  inverse: unary({ id: 'inverse', label: '1/x', keys: ['r'], write: (x) => `1/(${x})`, apply: (x) => div(ONE, x) }),
};
