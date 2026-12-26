import { CalcError, type Operation, type Word } from '../contracts';
import { signed } from '../word';

function nonZero(b: Word): void {
  if (b === 0n) throw new CalcError('No se puede dividir por cero');
}

export const arithmetic: Operation[] = [
  { id: 'add', label: '+', name: 'Sumar', keys: ['+'], place: 'pad', arity: 2, precedence: 2, apply: (a, b) => a + b },
  { id: 'sub', label: '−', name: 'Restar', keys: ['-'], place: 'pad', arity: 2, precedence: 2, apply: (a, b) => a - b },
  { id: 'mul', label: '×', name: 'Multiplicar', keys: ['*'], place: 'pad', arity: 2, precedence: 3, apply: (a, b) => a * b },
  {
    id: 'div', label: '÷', name: 'Dividir', keys: ['/'], place: 'pad', arity: 2, precedence: 3,
    apply(a, b, { width }) {
      nonZero(b);
      return signed(a, width) / signed(b, width);
    },
  },
  {
    id: 'mod', label: 'Mod', name: 'Resto de la división', keys: ['%'], place: 'pad', arity: 2, precedence: 3,
    apply(a, b, { width }) {
      nonZero(b);
      return signed(a, width) % signed(b, width);
    },
  },
  { id: 'neg', label: '±', name: 'Cambiar signo', keys: ['F9'], place: 'pad', arity: 1, keepsTyping: true, apply: (a) => -a },
];
