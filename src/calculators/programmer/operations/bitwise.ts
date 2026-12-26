import type { Operation } from '../contracts';

export const bitwise: Operation[] = [
  { id: 'and', label: 'And', name: 'Y lógico', keys: ['&'], arity: 2, precedence: 1, apply: (a, b) => a & b },
  { id: 'or', label: 'Or', name: 'O lógico', keys: ['|'], arity: 2, precedence: 0, apply: (a, b) => a | b },
  { id: 'xor', label: 'Xor', name: 'O exclusivo', keys: ['^'], arity: 2, precedence: 0, apply: (a, b) => a ^ b },
  { id: 'not', label: 'Not', name: 'Negación de bits', keys: ['~'], arity: 1, apply: (a) => ~a },
  { id: 'nand', label: 'Nand', name: 'Y lógico negado', arity: 2, precedence: 1, apply: (a, b) => ~(a & b) },
  { id: 'nor', label: 'Nor', name: 'O lógico negado', arity: 2, precedence: 1, apply: (a, b) => ~(a | b) },
];
