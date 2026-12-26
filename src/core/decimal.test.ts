import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { add, compare, decimal, div, formatDecimal, localize, mod, mul, sqrt, sub, trunc, type Decimal } from './decimal';

const plain = (x: Decimal) => formatDecimal(x);

describe('aritmética decimal exacta', () => {
  it('no arrastra los errores del binario', () => {
    expect(plain(add(decimal('0.1'), decimal('0.2')))).toBe('0.3');
    expect(plain(sub(decimal('1'), decimal('0.9')))).toBe('0.1');
    expect(plain(mul(decimal('1.1'), decimal('1.1')))).toBe('1.21');
    expect(plain(sub(decimal('100000000000000000000.1'), decimal('100000000000000000000')))).toBe('0.1');
  });
  it('dividir y volver a multiplicar recupera el número', () => {
    for (const n of ['3', '7', '9', '11', '0.3']) expect(plain(mul(div(decimal('1'), decimal(n)), decimal(n)))).toBe('1');
  });
  it('coincide con los enteros exactos en suma, resta y producto', () => {
    const digits = fc.bigInt({ min: -(10n ** 18n), max: 10n ** 18n });
    const places = fc.integer({ min: 0, max: 12 });
    const text = (n: bigint, p: number) => `${n}e-${p}`;
    return fc.assert(fc.property(digits, places, digits, places, (a, p, b, q) => {
      const scale = 10n ** BigInt(12 - p);
      const other = 10n ** BigInt(12 - q);
      const [x, y] = [decimal(text(a, p)), decimal(text(b, q))];
      expect(compare(add(x, y), decimal(`${a * scale + b * other}e-12`))).toBe(0);
      expect(compare(sub(x, y), decimal(`${a * scale - b * other}e-12`))).toBe(0);
      expect(compare(mul(x, y), decimal(`${a * b}e-${p + q}`))).toBe(0);
    }));
  });
  it('el resto lleva el signo del dividendo', () => {
    expect(plain(mod(decimal('7.5'), decimal('2')))).toBe('1.5');
    expect(plain(mod(decimal('-7.5'), decimal('2')))).toBe('-1.5');
    expect(plain(mod(decimal('1e30'), decimal('7')))).toBe('1'); // 10^6 ≡ 1 (mod 7)
  });
  it('trunca hacia cero', () => expect([plain(trunc(decimal('-2.9'))), plain(trunc(decimal('2.9')))]).toEqual(['-2', '2']));
  it('avisa al dividir por cero y al desbordar; lo diminuto es cero', () => {
    expect(() => div(decimal('1'), decimal('0'))).toThrow('divideByZero');
    expect(() => mod(decimal('1'), decimal('0'))).toThrow('divideByZero');
    expect(() => mul(decimal('1e9999'), decimal('10'))).toThrow('overflow');
    expect(plain(div(decimal('1e-9999'), decimal('10')))).toBe('0');
  });
  it('la raíz es exacta cuando existe y correcta hasta la última cifra', () => {
    expect(plain(sqrt(decimal('0.0625')))).toBe('0.25');
    expect(plain(sqrt(decimal('1e-30')))).toBe('0.000000000000001');
    expect(plain(mul(sqrt(decimal('7')), sqrt(decimal('7'))))).toBe('7');
    expect(plain(sqrt(decimal('2')))).toBe('1.4142135623730950488');
    expect(() => sqrt(decimal('-1'))).toThrow('domain');
  });
  it('sumar algo despreciable no se cuelga', () => expect(plain(add(decimal('1e9000'), decimal('1e-9000')))).toBe('1e+9000'));
});

describe('formato', () => {
  it.each([
    ['1234.5', '1234.5'], ['-0', '0'], ['0.00001', '0.00001'], ['100', '100'],
    ['12345678901234567890', '12345678901234567890'], ['123456789012345678901', '1.2345678901234567890e+20'],
    ['1e-30', '1e-30'], ['0.123456789012345678949', '0.12345678901234567895'], ['99999999999999999999.9', '1e+20'],
  ])('%s → %s', (text, expected) => expect(plain(decimal(text))).toBe(expected.replace(/0+e/, 'e')));
  it('en notación científica', () => {
    expect(formatDecimal(decimal('1234.5'), true)).toBe('1.2345e+3');
    expect(formatDecimal(decimal('0.05'), true)).toBe('5e-2');
    expect(formatDecimal(decimal('0'), true)).toBe('0e+0');
  });
  it('separa miles y decimales según el idioma', () => {
    expect(localize('-1234567.8901', '.', ',')).toBe('-1.234.567,8901');
    expect(localize('1234.5e+10', ',', '.')).toBe('1,234.5e+10');
    expect(localize('123.', '.', ',')).toBe('123,');
  });
});
