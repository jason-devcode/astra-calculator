import { add, div, mod, mul, negate, sub } from '@/core/decimal';
import type { Operation } from '../contracts';

export const arithmetic: Operation[] = [
  { id: 'add', label: '+', keys: ['+'], place: 'pad', arity: 2, precedence: 2, apply: add },
  { id: 'sub', label: '−', keys: ['-'], place: 'pad', arity: 2, precedence: 2, apply: sub },
  { id: 'mul', label: '×', keys: ['*'], place: 'pad', arity: 2, precedence: 3, apply: mul },
  { id: 'div', label: '÷', keys: ['/'], place: 'pad', arity: 2, precedence: 3, apply: div },
  { id: 'mod', label: 'Mod', keys: ['%'], place: 'pad', arity: 2, precedence: 3, apply: mod },
  { id: 'neg', label: '±', keys: ['F9'], place: 'pad', arity: 1, write: (x) => `−(${x})`, apply: negate },
];
