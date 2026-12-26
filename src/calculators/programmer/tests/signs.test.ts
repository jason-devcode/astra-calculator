import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Width } from '../contracts';
import { evaluate } from '../evaluate';
import { reduce } from '../engine';
import { operations } from '../operations';
import { format } from '../word';
import { press, run, start } from './helpers';

// Límites y cocientes escritos a mano; tercio y resto son los de 2^(n-1) entre 3.
const widths = [
  { width: 8, half: '128', top: '127', full: '255', third: '42', Signed: Int8Array, Unsigned: Uint8Array },
  { width: 16, half: '32768', top: '32767', full: '65535', third: '10922', Signed: Int16Array, Unsigned: Uint16Array },
  { width: 32, half: '2147483648', top: '2147483647', full: '4294967295', third: '715827882', Signed: Int32Array, Unsigned: Uint32Array },
  { width: 64, half: '9223372036854775808', top: '9223372036854775807', full: '18446744073709551615', third: '3074457345618258602', Signed: BigInt64Array, Unsigned: BigUint64Array },
] as const;

describe.each(widths)('$width bits', ({ width, half, top, full, third, Signed, Unsigned }) => {
  const shorter = (n: string) => n.slice(0, -1);

  describe('con signo', () => {
    it('admite el máximo y rechaza el siguiente', () => {
      expect(run(top, 10, width)).toBe(top);
      expect(run(half, 10, width)).toBe(shorter(half));
    });
    it('desborda del máximo al mínimo y al revés', () => {
      expect(run(`${top} add 1 =`, 10, width)).toBe(`-${half}`);
      expect(run(`${top} neg sub 2 =`, 10, width)).toBe(top);
    });
    it('divide y da el resto como negativo', () => {
      expect(run(`${top} add 1 = div 3 =`, 10, width)).toBe(`-${third}`);
      expect(run(`${top} add 1 = mod 3 =`, 10, width)).toBe('-2');
    });
  });

  describe('sin signo', () => {
    it('admite el máximo y rechaza el siguiente', () => {
      expect(run(full, 10, width, false)).toBe(full);
      const next = shorter(full) + String(Number(full.at(-1)) + 1);
      expect(run(next, 10, width, false)).toBe(shorter(full));
    });
    it('desborda del máximo a cero y al revés', () => {
      expect(run(`${full} add 1 =`, 10, width, false)).toBe('0');
      expect(run('0 sub 1 =', 10, width, false)).toBe(full);
    });
    it('divide y da el resto como positivo', () => {
      expect(run(`${half} div 3 =`, 10, width, false)).toBe(third);
      expect(run(`${half} mod 3 =`, 10, width, false)).toBe('2');
    });
  });

  it('cambiar la lectura no altera los bits', () => {
    const max = press(full, start(10, width, false));
    const signed = reduce(max, { type: 'sign', signed: true });
    expect(format(signed.value, 10, width, signed.signed)).toBe('-1');
    expect(reduce(signed, { type: 'sign', signed: false }).value).toBe(max.value);
  });

  it('al ensanchar conserva el número leído, con y sin signo', () => {
    for (const wider of ([16, 32, 64] as Width[]).filter((w) => w > width)) {
      const negative = reduce(press(`${top} neg`, start(10, width)), { type: 'width', width: wider });
      expect(format(negative.value, 10, wider)).toBe(`-${top}`);
      const large = reduce(press(full, start(10, width, false)), { type: 'width', width: wider });
      expect(format(large.value, 10, wider, false)).toBe(full);
    }
  });

  // Los arrays tipados leen y truncan los bits por su cuenta: no comparten código con el motor.
  it.each([['con signo', true, Signed], ['sin signo', false, Unsigned]] as const)('%s, las operaciones coinciden con los enteros nativos', (_, signed, Native) => {
    const load = (bits: bigint) => BigInt(new Native(new BigUint64Array([bits]).buffer)[0]!);
    const store = (n: bigint) => BigInt(new Unsigned(new BigInt64Array([n]).buffer)[0]!);
    const expected: Record<string, (a: bigint, b: bigint) => bigint> = {
      add: (a, b) => a + b, sub: (a, b) => a - b, mul: (a, b) => a * b, div: (a, b) => a / b, mod: (a, b) => a % b,
    };
    const bits = fc.oneof(
      fc.bigInt({ min: 0n, max: 2n ** BigInt(width) - 1n }),
      fc.constantFrom(0n, 1n, BigInt(top), BigInt(half), BigInt(full)),
    );
    return fc.assert(fc.property(bits, bits, fc.constantFrom(...Object.keys(expected)), (a, b, id) => {
      fc.pre(b !== 0n || (id !== 'div' && id !== 'mod'));
      const op = operations.get(id);
      if (op.arity !== 2) throw new Error('debe ser binaria');
      const actual = evaluate.binary(op, a, b, { width, signed, carry: false }).value;
      expect(actual, `${id} ${a} ${b}`).toBe(store(expected[id]!(load(a), load(b))));
    }), { numRuns: 500 });
  });
});
