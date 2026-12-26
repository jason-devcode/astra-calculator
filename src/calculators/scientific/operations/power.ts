import { decimal, magnitude, ONE } from '@/core/decimal';
import { basic } from '@/core/decimal-operations';
import type { Operation } from '../contracts';
import * as math from '../math';

const [THREE, TEN] = [decimal('3'), decimal('10')];

export const power: Operation[] = [
  { ...basic.square, second: 'cube' },
  { ...basic.sqrt, second: 'cbrt' },
  { id: 'pow', label: 'xʸ', infix: '^', keys: ['^'], second: 'root', arity: 2, precedence: 4, apply: math.pow },
  basic.inverse,
  { id: 'abs', label: '|x|', keys: ['|'], arity: 1, write: (x) => `|${x}|`, apply: (x) => ({ m: magnitude(x.m), e: x.e }) },
  { id: 'factorial', label: 'n!', keys: ['!'], arity: 1, write: (x) => `(${x})!`, apply: math.factorial },
  { id: 'cube', label: 'x³', arity: 1, write: (x) => `(${x})³`, apply: (x) => math.pow(x, THREE) },
  { id: 'cbrt', label: '∛', arity: 1, apply: (x) => math.root(x, THREE) },
  { id: 'root', label: 'ʸ√x', infix: 'ʸ√', arity: 2, precedence: 4, apply: math.root },
  { id: 'exp10', label: '10ˣ', arity: 1, write: (x) => `10^(${x})`, apply: (x) => math.pow(TEN, x) },
  { id: 'exp', label: 'eˣ', arity: 1, write: (x) => `e^(${x})`, apply: math.exp },
  { id: 'e', label: 'e', arity: 0, value: () => math.exp(ONE) },
];
