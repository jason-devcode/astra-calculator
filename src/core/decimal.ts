/** Decimales de coma flotante en base 10: 0,1 + 0,2 es exactamente 0,3. */
import { CalcError } from './flow';

/** m · 10^e, sin ceros finales en `m`. Se crea con `decimal()` o con las operaciones. */
export interface Decimal {
  readonly m: bigint;
  readonly e: number;
}

/** Cifras que se calculan; en pantalla se muestran menos para absorber el último redondeo. */
export const PRECISION = 40;
export const DISPLAY_DIGITS = 20;
export const MAX_EXPONENT = 9999;

export type DecimalError = 'divideByZero' | 'domain' | 'overflow';

export const ZERO: Decimal = { m: 0n, e: 0 };
export const ONE: Decimal = { m: 1n, e: 0 };

export const magnitude = (n: bigint): bigint => (n < 0n ? -n : n);
export const pow10 = (n: number): bigint => 10n ** BigInt(n);
const length = (m: bigint): number => magnitude(m).toString().length;

/** Posición de la primera cifra: 3 para 1234, -2 para 0,05. */
export const exponentOf = (x: Decimal): number => length(x.m) - 1 + x.e;

export function normal(m: bigint, e: number): Decimal {
  if (m === 0n) return ZERO;
  const zeros = /0*$/.exec(m.toString())![0].length;
  return zeros ? { m: m / pow10(zeros), e: e + zeros } : { m, e };
}

/** Redondea a `digits` cifras significativas, la mitad hacia fuera. */
export function round(x: Decimal, digits = PRECISION): Decimal {
  const extra = length(x.m) - digits;
  if (extra <= 0) return x;
  const unit = pow10(extra);
  const half = x.m < 0n ? -unit / 2n : unit / 2n;
  return normal((x.m + half) / unit, x.e + extra);
}

/** Resultado de una operación: redondeado y dentro del rango admitido. */
export function settle(x: Decimal): Decimal {
  const rounded = round(x);
  const exponent = exponentOf(rounded);
  if (exponent > MAX_EXPONENT) throw new CalcError<DecimalError>('overflow');
  return exponent < -MAX_EXPONENT ? ZERO : rounded;
}

/** Lee `-12.5e-3`. El texto debe ser válido. */
export function decimal(text: string): Decimal {
  const [mantissa, exponent = '0'] = text.split('e') as [string, string?];
  const [whole, fraction = ''] = mantissa.split('.') as [string, string?];
  return normal(BigInt(whole + fraction), Number(exponent) - fraction.length);
}

/** Parte entera de la raíz cuadrada, por el método de Newton. */
export function integerRoot(n: bigint): bigint {
  if (n < 2n) return n;
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) {
    const next = (x + n / x) >> 1n;
    if (next >= x) return x;
    x = next;
  }
}

// Versiones sin redondear, para cálculos intermedios.
export const exact = {
  add(a: Decimal, b: Decimal): Decimal {
    const e = Math.min(a.e, b.e);
    return normal(a.m * pow10(a.e - e) + b.m * pow10(b.e - e), e);
  },
  mul: (a: Decimal, b: Decimal): Decimal => normal(a.m * b.m, a.e + b.e),
  /** Con `digits` cifras correctas. */
  div(a: Decimal, b: Decimal, digits: number): Decimal {
    if (b.m === 0n) throw new CalcError<DecimalError>('divideByZero');
    const shift = Math.max(0, digits + length(b.m) - length(a.m) + 1);
    return normal((a.m * pow10(shift)) / b.m, a.e - b.e - shift);
  },
  /** Con `digits` cifras correctas. */
  sqrt(x: Decimal, digits: number): Decimal {
    if (x.m < 0n) throw new CalcError<DecimalError>('domain');
    const shift = 2 * digits + (x.e % 2 === 0 ? 0 : 1);
    return round(normal(integerRoot(x.m * pow10(shift)), (x.e - shift) / 2), digits);
  },
};

export const negate = (x: Decimal): Decimal => ({ m: -x.m, e: x.e });
export const compare = (a: Decimal, b: Decimal): number => {
  const { m } = exact.add(a, negate(b));
  return m > 0n ? 1 : m < 0n ? -1 : 0;
};

export function add(a: Decimal, b: Decimal): Decimal {
  if (a.m === 0n || b.m === 0n) return a.m === 0n ? b : a;
  // Si una es despreciable, alinearlas exigiría miles de cifras para nada.
  const gap = exponentOf(a) - exponentOf(b);
  if (Math.abs(gap) > PRECISION * 3) return gap > 0 ? a : b;
  return settle(exact.add(a, b));
}
export const sub = (a: Decimal, b: Decimal): Decimal => add(a, negate(b));
export const mul = (a: Decimal, b: Decimal): Decimal => settle(exact.mul(a, b));
export const div = (a: Decimal, b: Decimal): Decimal => settle(exact.div(a, b, PRECISION + 10));

export const sqrt = (x: Decimal): Decimal => settle(exact.sqrt(x, PRECISION * 2));

export const isInteger = (x: Decimal): boolean => x.e >= 0;
export const trunc = (x: Decimal): Decimal => (x.e >= 0 ? x : normal(x.m / pow10(-x.e), 0));

export function mod(a: Decimal, b: Decimal): Decimal {
  if (b.m === 0n) throw new CalcError<DecimalError>('divideByZero');
  const e = Math.min(a.e, b.e);
  return settle(normal((a.m * pow10(a.e - e)) % (b.m * pow10(b.e - e)), e));
}

/** Texto con punto decimal. Pasa solo a notación científica si no cabría de otra forma. */
export function formatDecimal(x: Decimal, exponential = false): string {
  const { m, e } = round(x, DISPLAY_DIGITS);
  const sign = m < 0n ? '-' : '';
  const digits = magnitude(m).toString();
  const exponent = digits.length - 1 + e;
  if (exponential || exponent >= DISPLAY_DIGITS || -e > DISPLAY_DIGITS + 2) {
    const fraction = digits.slice(1);
    return `${sign}${digits[0]}${fraction && `.${fraction}`}e${exponent < 0 ? '-' : '+'}${Math.abs(exponent)}`;
  }
  if (e >= 0) return sign + digits + '0'.repeat(e);
  const padded = digits.padStart(1 - e, '0');
  return `${sign}${padded.slice(0, e)}.${padded.slice(e)}`;
}

/** Pone los separadores del idioma a un número escrito con punto decimal. */
export function localize(text: string, thousands: string, point: string): string {
  const [, whole, rest] = /^(-?\d+)(.*)$/.exec(text)!;
  return whole!.replace(/\B(?=(\d{3})+$)/g, thousands) + rest!.replace('.', point);
}
