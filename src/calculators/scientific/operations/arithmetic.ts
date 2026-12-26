import { mod } from '@/core/decimal';
import { basic } from '@/core/decimal-operations';
import type { Operation } from '../contracts';

const { add, sub, mul, div, neg } = basic;

export const arithmetic: Operation[] = [
  ...[add, sub, mul, div, neg].map((op) => ({ ...op, place: 'pad' as const })),
  { id: 'mod', label: '%', keys: ['%'], place: 'pad', arity: 2, precedence: 3, apply: mod },
];
