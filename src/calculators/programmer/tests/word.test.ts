import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Width } from '../contracts';
import { format, group, resize, signed, wrap } from '../word';

// Oráculo independiente: los arrays tipados hacen el complemento a dos en el motor de JS.
const typed = {
  8: [Uint8Array, Int8Array],
  16: [Uint16Array, Int16Array],
  32: [Uint32Array, Int32Array],
  64: [BigUint64Array, BigInt64Array],
} as const;
function hardware(value: bigint, width: Width): { u: bigint; s: bigint } {
  const buffer = new BigUint64Array([value & 0xffff_ffff_ffff_ffffn]).buffer; // little-endian
  const [U, S] = typed[width];
  return { u: BigInt(new U(buffer)[0]!), s: BigInt(new S(buffer)[0]!) };
}
const anyWidth = fc.constantFrom<Width[]>(8, 16, 32, 64);
const anyInt = fc.bigInt({ min: -(2n ** 63n), max: 2n ** 64n - 1n });

describe('complemento a dos', () => {
  it('coincide con los arrays tipados en todos los anchos', () => {
    return fc.assert(fc.property(anyInt, anyWidth, (n, width) => {
      const expected = hardware(BigInt.asUintN(64, n), width);
      expect(wrap(n, width)).toBe(expected.u);
      expect(signed(wrap(n, width), width)).toBe(expected.s);
    }));
  });
  it('al cambiar de ancho conserva el signo y trunca los bits altos', () => {
    expect(resize(0xffn, 8, 16)).toBe(0xffffn);
    expect(resize(0x7fn, 8, 64)).toBe(0x7fn);
    expect(resize(0x1234n, 16, 8)).toBe(0x34n);
  });
  it('sin signo, al ensanchar rellena con ceros', () => {
    expect(resize(0xffn, 8, 16, false)).toBe(0xffn);
  });
});

describe('formato', () => {
  it('reproduce los valores de la calculadora de Windows', () => {
    const v = 0xff12345an;
    expect(group(format(v, 16, 64), 16)).toBe('FF12 345A');
    expect(format(v, 10, 64)).toBe('4279383130');
    expect(group(format(v, 8, 64), 8)).toBe('37 704 432 132');
    expect(group(format(v, 2, 64), 2)).toBe('1111 1111 0001 0010 0011 0100 0101 1010');
    expect(group(format(42n, 2, 64), 2)).toBe('0010 1010');
  });
  it('muestra decimal con signo y el resto como patrón de bits', () => {
    expect(format(0xffn, 10, 8)).toBe('-1');
    expect(format(0x80n, 10, 8)).toBe('-128');
    expect(format(0xffn, 10, 8, false)).toBe('255');
    expect(format(0xffffffffffffffffn, 10, 64, false)).toBe('18446744073709551615');
    expect(format(0xffn, 16, 8)).toBe('FF');
    expect(group('-9223372036854775808', 10)).toBe('-9.223.372.036.854.775.808');
    expect(group('0', 2)).toBe('0');
  });
  it('en 32 bits equivale a leer el texto con parseInt', () => {
    return fc.assert(fc.property(fc.integer({ min: 0, max: 2 ** 32 - 1 }), fc.constantFrom(2, 8, 16), (n, base) => {
      expect(parseInt(format(BigInt(n), base as 2 | 8 | 16, 32), base)).toBe(n);
    }));
  });
});
