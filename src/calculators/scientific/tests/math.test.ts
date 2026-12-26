import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compare, decimal, exact, formatDecimal, type Decimal } from '@/core/decimal';
import type { Angle } from '../contracts';
import * as math from '../math';
import { functions } from './functions';
import reference from './reference.json';

const abs = (x: Decimal): Decimal => ({ m: x.m < 0n ? -x.m : x.m, e: x.e });

// Valores calculados con `bc` a 120 cifras (make-reference.py).
describe('38 cifras correctas frente a bc', () => {
  it.each(reference as [string, string[], Angle, string][])('%s %s %s', (name, args, unit, expected) => {
    const want = decimal(expected.toLowerCase());
    const got = functions[name]!(args.map(decimal), unit);
    const error = abs(exact.add(got, { m: -want.m, e: want.e }));
    expect(compare(error, exact.mul(abs(want), decimal('1e-38'))), formatDecimal(got)).toBeLessThanOrEqual(0);
  });
});

describe('frente a la coma flotante nativa, en cualquier punto', () => {
  const near = (got: Decimal, want: number) => {
    const value = Number(`${got.m}e${got.e}`);
    expect(Math.abs(value - want)).toBeLessThanOrEqual(1e-11 * Math.max(1, Math.abs(want)));
  };
  const real = fc.integer({ min: -30_000, max: 30_000 }).map((n) => n / 1000);
  const d = (n: number) => decimal(String(n));
  it.each([
    ['sin', Math.sin], ['cos', Math.cos], ['atan', Math.atan], ['sinh', Math.sinh], ['cosh', Math.cosh], ['tanh', Math.tanh], ['asinh', Math.asinh], ['exp', Math.exp],
  ] as const)('%s', (name, native) => fc.assert(
    fc.property(real, (x) => near(functions[name]!([d(x)], 'rad'), native(x))), { numRuns: 60 },
  ));
  it('ln y pow', () => fc.assert(fc.property(real, real, (a, b) => {
    fc.pre(a !== 0);
    near(math.ln(d(Math.abs(a))), Math.log(Math.abs(a)));
    near(math.pow(d(Math.abs(a)), d(b / 10)), Math.abs(a) ** (b / 10));
  }), { numRuns: 60 }));
});
