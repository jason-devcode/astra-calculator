import { CalcError } from '@/core/flow';
import type { Operation, Word } from '../contracts';
import { read } from '../word';

function nonZero(b: Word): void {
  if (b === 0n) throw new CalcError('divideByZero');
}

export const arithmetic: Operation[] = [
  { id: 'add', label: '+', keys: ['+'], place: 'pad', arity: 2, precedence: 2, apply: (a, b) => a + b },
  { id: 'sub', label: '−', keys: ['-'], place: 'pad', arity: 2, precedence: 2, apply: (a, b) => a - b },
  { id: 'mul', label: '×', keys: ['*'], place: 'pad', arity: 2, precedence: 3, apply: (a, b) => a * b },
  {
    id: 'div', label: '÷', keys: ['/'], place: 'pad', arity: 2, precedence: 3,
    apply(a, b, env) {
      nonZero(b);
      return read(a, env) / read(b, env);
    },
  },
  {
    id: 'mod', label: 'Mod', keys: ['%'], place: 'pad', arity: 2, precedence: 3,
    apply(a, b, env) {
      nonZero(b);
      return read(a, env) % read(b, env);
    },
  },
  { id: 'neg', label: '±', keys: ['F9'], place: 'pad', arity: 1, keepsTyping: true, apply: (a) => -a },
];
