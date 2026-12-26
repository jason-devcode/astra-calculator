import { decimal, div, magnitude, mul, ONE, sqrt } from '@/core/decimal';
import type { Operation } from '../contracts';
import * as math from '../math';

const [THREE, TEN] = [decimal('3'), decimal('10')];

export const power: Operation[] = [
  { id: 'square', label: 'x²', keys: ['q'], second: 'cube', arity: 1, write: (x) => `(${x})²`, apply: (x) => mul(x, x) },
  { id: 'sqrt', label: '√', keys: ['@'], second: 'cbrt', arity: 1, apply: sqrt },
  { id: 'pow', label: 'xʸ', infix: '^', keys: ['^'], second: 'root', arity: 2, precedence: 4, apply: math.pow },
  { id: 'inverse', label: '1/x', keys: ['r'], arity: 1, write: (x) => `1/(${x})`, apply: (x) => div(ONE, x) },
  { id: 'abs', label: '|x|', keys: ['|'], arity: 1, write: (x) => `|${x}|`, apply: (x) => ({ m: magnitude(x.m), e: x.e }) },
  { id: 'factorial', label: 'n!', keys: ['!'], arity: 1, write: (x) => `(${x})!`, apply: math.factorial },
  { id: 'cube', label: 'x³', arity: 1, write: (x) => `(${x})³`, apply: (x) => math.pow(x, THREE) },
  { id: 'cbrt', label: '∛', arity: 1, apply: (x) => math.root(x, THREE) },
  { id: 'root', label: 'ʸ√x', infix: 'ʸ√', arity: 2, precedence: 4, apply: math.root },
  { id: 'exp10', label: '10ˣ', arity: 1, write: (x) => `10^(${x})`, apply: (x) => math.pow(TEN, x) },
  { id: 'exp', label: 'eˣ', arity: 1, write: (x) => `e^(${x})`, apply: math.exp },
  { id: 'e', label: 'e', arity: 0, value: () => math.exp(ONE) },
];
