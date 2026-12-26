import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Env, Width } from '../contracts';
import { evaluate } from '../evaluate';
import { operations } from '../operations';

const env = (width: Width, carry = false, signed = true): Env => ({ width, carry, signed });
function apply(id: string, width: Width, ...args: bigint[]): bigint {
  const op = operations.get(id);
  return op.arity === 1
    ? evaluate.unary(op, args[0]!, env(width)).value
    : evaluate.binary(op, args[0]!, args[1]!, env(width)).value;
}

// Validación contra los operadores enteros de 32 bits de la propia CPU/JS, no contra BigInt.
describe('32 bits frente a los operadores nativos', () => {
  const native: Record<string, (a: number, b: number) => number> = {
    add: (a, b) => (a + b) | 0,
    sub: (a, b) => (a - b) | 0,
    mul: Math.imul,
    div: (a, b) => (a / b) | 0,
    mod: (a, b) => a % b | 0,
    and: (a, b) => a & b,
    or: (a, b) => a | b,
    xor: (a, b) => a ^ b,
    nand: (a, b) => ~(a & b),
    nor: (a, b) => ~(a | b),
  };
  const int = fc.oneof(fc.integer(), fc.constantFrom(0, 1, -1, 2 ** 31 - 1, -(2 ** 31)));
  const u = (n: number) => BigInt(n >>> 0);

  it.each(Object.keys(native))('%s', (id) => {
    return fc.assert(fc.property(int, int, (a, b) => {
      fc.pre(b !== 0 || (id !== 'div' && id !== 'mod'));
      expect(apply(id, 32, u(a), u(b))).toBe(u(native[id]!(a, b)));
    }), { numRuns: 500 });
  });

  it('desplazamientos', () => {
    return fc.assert(fc.property(int, fc.integer({ min: 0, max: 31 }), (a, n) => {
      expect(apply('lsh', 32, u(a), BigInt(n))).toBe(u(a << n));
      expect(apply('rsh', 32, u(a), BigInt(n))).toBe(BigInt(a >>> n));
    }));
  });
});

describe('sin signo', () => {
  const unsigned = (id: string, width: Width, a: bigint, b: bigint): bigint => {
    const op = operations.get(id);
    if (op.arity !== 2) throw new Error('debe ser binaria');
    return evaluate.binary(op, a, b, env(width, false, false)).value;
  };
  it('división y resto coinciden con los de números positivos', () => {
    const uint = fc.integer({ min: 0, max: 2 ** 32 - 1 });
    return fc.assert(fc.property(uint, uint, (a, b) => {
      fc.pre(b !== 0);
      expect(unsigned('div', 32, BigInt(a), BigInt(b))).toBe(BigInt(Math.floor(a / b)));
      expect(unsigned('mod', 32, BigInt(a), BigInt(b))).toBe(BigInt(a % b));
    }));
  });
  it('un desplazamiento grande no se toma por negativo', () => {
    expect(unsigned('lsh', 8, 1n, 0xffn)).toBe(0n);
  });
});

describe('64 bits: precisión más allá de 2^53', () => {
  it('no pierde el último dígito', () => {
    expect(apply('add', 64, 9007199254740992n, 1n)).toBe(9007199254740993n);
    // Mayor cuadrado que cabe en int64; un double lo redondea.
    expect(apply('mul', 64, 3037000499n, 3037000499n)).toBe(9223372030926249001n);
    expect(apply('mul', 64, 0xffffffffffffffffn, 0xffffffffffffffffn)).toBe(1n); // (-1)·(-1)
  });
  it('desborda como un registro', () => {
    expect(apply('add', 64, 0x7fffffffffffffffn, 1n)).toBe(0x8000000000000000n);
    expect(apply('div', 64, 0x8000000000000000n, 0xffffffffffffffffn)).toBe(0x8000000000000000n);
  });
  it('cociente y resto cumplen a = q·b + r, con r del signo de a', () => {
    const i64 = fc.bigInt({ min: -(2n ** 63n) + 1n, max: 2n ** 63n - 1n });
    return fc.assert(fc.property(i64, i64, (a, b) => {
      fc.pre(b !== 0n);
      const M = 2n ** 64n;
      const u = (n: bigint) => (n < 0n ? n + M : n);
      const s = (n: bigint) => (n >= M / 2n ? n - M : n);
      const q = s(apply('div', 64, u(a), u(b)));
      const r = s(apply('mod', 64, u(a), u(b)));
      const abs = (n: bigint) => (n < 0n ? -n : n);
      expect(q * b + r).toBe(a);
      expect(abs(r) < abs(b)).toBe(true);
      expect(r === 0n || r < 0n === a < 0n).toBe(true);
    }));
  });
});

describe('rotaciones y bordes', () => {
  it('circulares: el bit que sale entra por el otro lado', () => {
    expect(apply('rol', 8, 0b1000_0001n)).toBe(0b0000_0011n);
    expect(apply('ror', 8, 0b1000_0001n)).toBe(0b1100_0000n);
  });
  it('con acarreo: el bit que sale queda en el acarreo', () => {
    const rcl = operations.get('rcl');
    const rcr = operations.get('rcr');
    if (rcl.arity !== 1 || rcr.arity !== 1) throw new Error('deben ser unarias');
    expect(evaluate.unary(rcl, 0x80n, env(8))).toEqual({ value: 0n, carry: true });
    expect(evaluate.unary(rcl, 0n, env(8, true))).toEqual({ value: 1n, carry: false });
    expect(evaluate.unary(rcr, 1n, env(8))).toEqual({ value: 0n, carry: true });
    expect(evaluate.unary(rcr, 0n, env(8, true))).toEqual({ value: 0x80n, carry: false });
  });
  it('desplazar todo el ancho o más vacía el registro', () => {
    expect(apply('lsh', 8, 0xffn, 8n)).toBe(0n);
    expect(apply('rsh', 8, 0xffn, 100n)).toBe(0n);
    // Un desplazamiento enorme no debe intentar reservar memoria.
    expect(apply('lsh', 64, 1n, 0x7fffffffffffffffn)).toBe(0n);
  });
  it('a la derecha entra un cero aunque el número sea negativo', () => {
    expect(apply('rsh', 8, 0b1000_0000n, 1n)).toBe(0b0100_0000n);
  });
  it('rechaza dividir por cero y desplazar en negativo', () => {
    expect(() => apply('div', 64, 1n, 0n)).toThrow('dividir por cero');
    expect(() => apply('mod', 64, 1n, 0n)).toThrow('dividir por cero');
    expect(() => apply('lsh', 8, 1n, 0xffn)).toThrow('negativo');
  });
  it('not y cambio de signo', () => {
    expect(apply('not', 16, 0x00ffn)).toBe(0xff00n);
    expect(apply('neg', 8, 1n)).toBe(0xffn);
    expect(apply('neg', 8, 0x80n)).toBe(0x80n);
  });
});
