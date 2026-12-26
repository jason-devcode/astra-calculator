/**
 * Funciones elementales con 40 cifras. Por dentro trabajan en coma fija con enteros:
 * `n` representa n / SCALE. Las 90 cifras dan margen de sobra para los redondeos intermedios.
 */
import {
  compare, decimal, exact, exponentOf, isInteger, magnitude, MAX_EXPONENT, negate, normal, ONE, pow10, round, settle, trunc, ZERO,
  type Decimal,
} from '@/core/decimal';
import { CalcError } from '@/core/flow';
import type { Angle, ErrorCode } from './contracts';

const PLACES = 90;
const WORKING = 80;
const SCALE = pow10(PLACES);
const TWO = decimal('2');
/** Por debajo de esto, f(x) = x con todas las cifras (sen, tan, atan, sinh…). */
const TINY = -21;

const fail = (code: ErrorCode): never => {
  throw new CalcError<ErrorCode>(code);
};
const toFixed = (x: Decimal): bigint => {
  const shift = x.e + PLACES;
  return shift >= 0 ? x.m * pow10(shift) : x.m / pow10(-shift);
};
const fromFixed = (n: bigint, places = PLACES): Decimal => round(normal(n, -places), WORKING);
const times = (a: bigint, b: bigint): bigint => (a * b) / SCALE;
const isTiny = (x: Decimal): boolean => x.m === 0n || exponentOf(x) < TINY;

const plus = (a: Decimal, b: Decimal): Decimal => round(exact.add(a, b), WORKING);
const by = (a: Decimal, b: Decimal): Decimal => round(exact.mul(a, b), WORKING);
const over = (a: Decimal, b: Decimal): Decimal => round(exact.div(a, b, WORKING), WORKING);
const HALF = decimal('0.5');

/** Suma una serie mientras los términos aporten algo. */
function series(first: bigint, next: (term: bigint, k: number) => bigint, value = (term: bigint, _k: number) => term): bigint {
  let sum = 0n;
  let term = first;
  for (let k = 0; term !== 0n; k++) {
    sum += value(term, k);
    term = next(term, k);
  }
  return sum;
}

/** π·10^places, con la fórmula de Machin. */
const piCache = new Map<number, bigint>();
function piFixed(places: number): bigint {
  const known = piCache.get(places);
  if (known) return known;
  const unit = pow10(places + 10);
  const arctanInverse = (n: bigint) => series(unit / n, (t) => -t / (n * n), (t, k) => t / BigInt(2 * k + 1));
  const pi = (16n * arctanInverse(5n) - 4n * arctanInverse(239n)) / pow10(10);
  piCache.set(places, pi);
  return pi;
}
const PI = (): Decimal => fromFixed(piFixed(PLACES));
export const pi = (): Decimal => settle(PI());

function squareRoot(n: bigint): bigint {
  if (n < 2n) return n;
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) {
    const next = (x + n / x) >> 1n;
    if (next >= x) return x;
    x = next;
  }
}

function rootOf(x: Decimal): Decimal {
  if (x.m < 0n) fail('domain');
  const shift = 2 * WORKING + (x.e % 2 === 0 ? 0 : 1);
  return round(normal(squareRoot(x.m * pow10(shift)), (x.e - shift) / 2), WORKING);
}
export const sqrt = (x: Decimal): Decimal => settle(rootOf(x));

// ── Exponencial y logaritmo ──

/** ln y para y ≈ 1..10: acerca y a 1 con raíces y suma la serie de atanh. */
function lnFixed(y: bigint): bigint {
  const roots = 5;
  for (let i = 0; i < roots; i++) y = squareRoot(y * SCALE);
  const z = ((y - SCALE) * SCALE) / (y + SCALE);
  const z2 = times(z, z);
  return series(z, (t) => times(t, z2), (t, k) => t / BigInt(2 * k + 1)) << BigInt(roots + 1);
}
let ln10Cache: bigint | undefined;
const LN10 = (): bigint => (ln10Cache ??= lnFixed(10n * SCALE));

function expOf(x: Decimal): Decimal {
  if (x.m === 0n) return ONE;
  if (exponentOf(x) > 5) return x.m > 0n ? fail('overflow') : ZERO;
  const k = Math.round(Number(`${x.m}e${x.e}`) / Math.LN10);
  if (k > MAX_EXPONENT * 2) fail('overflow');
  if (k < -MAX_EXPONENT * 2) return ZERO;
  const halvings = 8n;
  const r = (toFixed(x) - BigInt(k) * LN10()) >> halvings;
  let y = series(SCALE, (t, i) => times(t, r) / BigInt(i + 1));
  for (let i = 0n; i < halvings; i++) y = times(y, y);
  const { m, e } = fromFixed(y);
  return { m, e: e + k };
}
export const exp = (x: Decimal): Decimal => settle(expOf(x));

function lnOf(x: Decimal): Decimal {
  if (x.m <= 0n) fail('domain');
  let k = exponentOf(x);
  let y = toFixed({ m: x.m, e: x.e - k });
  // Entre 0,3 y 3: cerca de 1 no se restan dos números casi iguales.
  if (y > 3n * SCALE) {
    y /= 10n;
    k += 1;
  }
  return fromFixed(lnFixed(y) + BigInt(k) * LN10());
}
export const ln = (x: Decimal): Decimal => settle(lnOf(x));
export const log10 = (x: Decimal): Decimal => settle(over(lnOf(x), fromFixed(LN10())));

// ── Potencias ──

function integerPower(base: Decimal, n: number): Decimal {
  let result = ONE;
  for (let square = base; n > 0; n = Math.floor(n / 2)) {
    if (n % 2) result = by(result, square);
    if (n > 1) square = by(square, square);
  }
  return result;
}
const isOdd = (x: Decimal): boolean => x.e === 0 && x.m % 2n !== 0n;

export function pow(base: Decimal, exponent: Decimal): Decimal {
  if (exponent.m === 0n) return ONE;
  if (base.m === 0n) return exponent.m < 0n ? fail('divideByZero') : ZERO;
  const whole = isInteger(exponent);
  if (whole && exponentOf(exponent) < 5) {
    const power = integerPower(base, Number(magnitude(exponent.m)) * 10 ** exponent.e);
    return settle(exponent.m < 0n ? over(ONE, power) : power);
  }
  if (base.m < 0n && !whole) fail('domain');
  const size = expOf(by(exponent, lnOf({ m: magnitude(base.m), e: base.e })));
  return settle(base.m < 0n && isOdd(exponent) ? negate(size) : size);
}

/** Raíz n-ésima. La de un negativo solo existe si n es impar. */
export function root(x: Decimal, n: Decimal): Decimal {
  if (n.m === 0n) fail('divideByZero');
  if (x.m === 0n) return n.m < 0n ? fail('divideByZero') : ZERO;
  if (x.m < 0n) return isInteger(n) && isOdd(n) ? negate(root(negate(x), n)) : fail('domain');
  return settle(expOf(over(lnOf(x), n)));
}

const FACTORIAL_LIMIT = 3248; // el siguiente pasa de 10^9999
export function factorial(x: Decimal): Decimal {
  if (x.m < 0n || !isInteger(x) || exponentOf(x) > 3) fail('factorial');
  const n = Number(x.m) * 10 ** x.e;
  if (n > FACTORIAL_LIMIT) fail('factorial');
  let product = 1n;
  for (let i = 2; i <= n; i++) product *= BigInt(i);
  return settle(normal(product, 0));
}

// ── Trigonometría ──

const HALF_TURN: Record<Exclude<Angle, 'rad'>, Decimal> = { deg: decimal('180'), grad: decimal('200') };

/** Cuadrante y resto en radianes [0, π/2). En grados la reducción es exacta: sen 180° es 0. */
function reduce(x: Decimal, unit: Angle): { quadrant: number; rest: bigint } {
  let turns: bigint;
  let rest: bigint;
  if (unit === 'rad') {
    if (exponentOf(x) >= 30) fail('tooLarge'); // no quedan cifras para saber en qué punto de la vuelta cae
    const places = PLACES + Math.max(0, exponentOf(x));
    const quarter = piFixed(places) / 2n;
    const shift = x.e + places;
    const value = shift >= 0 ? x.m * pow10(shift) : x.m / pow10(-shift);
    turns = value / quarter - (value < 0n && value % quarter !== 0n ? 1n : 0n);
    rest = value - turns * quarter;
    // x tiene 40 cifras: si queda a menos de su propio error de un múltiplo de π/2, es ese múltiplo.
    const tolerance = magnitude(value) / pow10(38);
    if (quarter - rest <= tolerance) {
      turns += 1n;
      rest = 0n;
    } else if (rest <= tolerance && turns !== 0n) rest = 0n;
    rest /= pow10(places - PLACES);
  } else {
    const quarter = exact.mul(HALF_TURN[unit], HALF);
    let whole = trunc(exact.div(x, quarter, Math.max(0, exponentOf(x)) + 5));
    if (compare(exact.mul(whole, quarter), x) > 0) whole = exact.add(whole, decimal('-1'));
    turns = whole.m * pow10(whole.e);
    const left = exact.add(x, negate(exact.mul(whole, quarter)));
    rest = (toFixed(left) * piFixed(PLACES)) / toFixed(HALF_TURN[unit]);
  }
  return { quadrant: Number(((turns % 4n) + 4n) % 4n), rest };
}

function circular(x: Decimal, unit: Angle): { sin: Decimal; cos: Decimal } {
  const { quadrant, rest } = reduce(x, unit);
  const square = times(rest, rest);
  const s = fromFixed(series(rest, (t, k) => -times(t, square) / BigInt((2 * k + 2) * (2 * k + 3))));
  const c = fromFixed(series(SCALE, (t, k) => -times(t, square) / BigInt((2 * k + 1) * (2 * k + 2))));
  return [{ sin: s, cos: c }, { sin: c, cos: negate(s) }, { sin: negate(s), cos: negate(c) }, { sin: negate(c), cos: s }][quadrant]!;
}
const toRadians = (x: Decimal, unit: Angle): Decimal => (unit === 'rad' ? x : over(by(x, PI()), HALF_TURN[unit]));
const fromRadians = (x: Decimal, unit: Angle): Decimal => settle(unit === 'rad' ? x : over(by(x, HALF_TURN[unit]), PI()));

export const sin = (x: Decimal, unit: Angle): Decimal => settle(isTiny(x) ? toRadians(x, unit) : circular(x, unit).sin);
export const cos = (x: Decimal, unit: Angle): Decimal => settle(circular(x, unit).cos);
export function tan(x: Decimal, unit: Angle): Decimal {
  if (isTiny(x)) return settle(toRadians(x, unit));
  const { sin: s, cos: c } = circular(x, unit);
  return c.m === 0n ? fail('domain') : settle(over(s, c));
}

function atanOf(x: Decimal): Decimal {
  if (isTiny(x)) return x;
  if (x.m < 0n) return negate(atanOf(negate(x)));
  if (compare(x, ONE) > 0) return plus(by(PI(), HALF), negate(atanOf(over(ONE, x))));
  // atan x = 2·atan(x / (1 + √(1 + x²))): tres veces bastan para que la serie converja rápido.
  const halvings = 3;
  for (let i = 0; i < halvings; i++) x = over(x, plus(ONE, rootOf(plus(ONE, by(x, x)))));
  const t = toFixed(x);
  const square = times(t, t);
  return by(fromFixed(series(t, (term) => -times(term, square), (term, k) => term / BigInt(2 * k + 1))), decimal(String(2 ** halvings)));
}
export const atan = (x: Decimal, unit: Angle): Decimal => fromRadians(atanOf(x), unit);

const assertUnit = (x: Decimal): void => {
  if (compare({ m: magnitude(x.m), e: x.e }, ONE) > 0) fail('domain');
};
export function asin(x: Decimal, unit: Angle): Decimal {
  assertUnit(x);
  const adjacent = rootOf(exact.add(ONE, negate(exact.mul(x, x))));
  return fromRadians(by(TWO, atanOf(over(x, plus(ONE, adjacent)))), unit);
}
export function acos(x: Decimal, unit: Angle): Decimal {
  assertUnit(x);
  const positive = (y: Decimal) => by(TWO, atanOf(rootOf(over(exact.add(ONE, negate(y)), exact.add(ONE, y)))));
  return fromRadians(x.m < 0n ? plus(PI(), negate(positive(negate(x)))) : positive(x), unit);
}

// ── Hiperbólicas ──

const halfSum = (a: Decimal, b: Decimal): Decimal => by(HALF, plus(a, b));
export const sinh = (x: Decimal): Decimal => settle(isTiny(x) ? x : halfSum(expOf(x), negate(expOf(negate(x)))));
export const cosh = (x: Decimal): Decimal => settle(halfSum(expOf(x), expOf(negate(x))));
export function tanh(x: Decimal): Decimal {
  if (isTiny(x)) return x;
  if (exponentOf(x) > 2) return x.m > 0n ? ONE : negate(ONE); // ya es 1 con todas las cifras
  const [a, b] = [expOf(x), expOf(negate(x))];
  return settle(over(plus(a, negate(b)), plus(a, b)));
}
export function asinh(x: Decimal): Decimal {
  if (isTiny(x)) return x;
  if (x.m < 0n) return negate(asinh(negate(x)));
  return settle(lnOf(plus(x, rootOf(plus(by(x, x), ONE)))));
}
export const acosh = (x: Decimal): Decimal =>
  compare(x, ONE) < 0 ? fail('domain') : settle(lnOf(plus(x, rootOf(exact.add(exact.mul(x, x), negate(ONE))))));
export function atanh(x: Decimal): Decimal {
  if (isTiny(x)) return x;
  if (compare({ m: magnitude(x.m), e: x.e }, ONE) >= 0) fail('domain');
  return settle(by(HALF, lnOf(over(exact.add(ONE, x), exact.add(ONE, negate(x))))));
}

