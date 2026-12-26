import type { Operation } from '../contracts';

export const bitwise: Operation[] = [
  { id: 'and', label: 'And', keys: ['&'], arity: 2, precedence: 1, apply: (a, b) => a & b },
  { id: 'or', label: 'Or', keys: ['|'], arity: 2, precedence: 0, apply: (a, b) => a | b },
  { id: 'xor', label: 'Xor', keys: ['^'], arity: 2, precedence: 0, apply: (a, b) => a ^ b },
  { id: 'not', label: 'Not', keys: ['~'], arity: 1, apply: (a) => ~a },
  { id: 'nand', label: 'Nand', arity: 2, precedence: 1, apply: (a, b) => ~(a & b) },
  { id: 'nor', label: 'Nor', arity: 2, precedence: 1, apply: (a, b) => ~(a | b) },
];
