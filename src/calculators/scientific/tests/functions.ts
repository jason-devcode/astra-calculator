import { decimal, sqrt, type Decimal } from '@/core/decimal';
import type { Angle } from '../contracts';
import * as math from '../math';

/** Las funciones de `math.ts` por nombre, como aparecen en reference.json. */
export const functions: Record<string, (args: Decimal[], angle: Angle) => Decimal> = {
  sin: ([x], u) => math.sin(x!, u), cos: ([x], u) => math.cos(x!, u), tan: ([x], u) => math.tan(x!, u),
  asin: ([x], u) => math.asin(x!, u), acos: ([x], u) => math.acos(x!, u), atan: ([x], u) => math.atan(x!, u),
  sinh: ([x]) => math.sinh(x!), cosh: ([x]) => math.cosh(x!), tanh: ([x]) => math.tanh(x!),
  asinh: ([x]) => math.asinh(x!), acosh: ([x]) => math.acosh(x!), atanh: ([x]) => math.atanh(x!),
  exp: ([x]) => math.exp(x!), ln: ([x]) => math.ln(x!), log: ([x]) => math.log10(x!),
  sqrt: ([x]) => sqrt(x!), cbrt: ([x]) => math.root(x!, decimal('3')),
  pow: ([x, y]) => math.pow(x!, y!), root: ([x, y]) => math.root(x!, y!),
};
