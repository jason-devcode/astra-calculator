import { decimal, DISPLAY_DIGITS, settle, type Decimal } from '@/core/decimal';

/**
 * El número tal como se está escribiendo: `-12.50e+3`. Se guarda como texto porque
 * `1.50` y `1.5` valen lo mismo pero no se ven igual.
 */
export type Entry = string;

const EXPONENT_DIGITS = 4;

export const typeDigit = (entry: Entry, digit: number): Entry => {
  const [mantissa, exponent] = entry.split('e') as [string, string?];
  if (exponent !== undefined) return exponent.length > EXPONENT_DIGITS ? entry : `${mantissa}e${exponent.replace(/0$/, '')}${digit}`;
  if (/^-?0$/.test(mantissa)) return mantissa.replace('0', String(digit));
  const significant = mantissa.replace(/[-.]/g, '').replace(/^0+/, '');
  return significant.length >= DISPLAY_DIGITS ? entry : mantissa + digit;
};

export const typePoint = (entry: Entry): Entry => (/[.e]/.test(entry) ? entry : `${entry}.`);
export const typeExponent = (entry: Entry): Entry => (entry.includes('e') ? entry : `${entry}e+`);

/** Cambia el signo de la parte que se está escribiendo. */
export const flipSign = (entry: Entry): Entry =>
  entry.includes('e')
    ? entry.replace(/e([+-])/, (_, sign: string) => (sign === '+' ? 'e-' : 'e+'))
    : entry.startsWith('-') ? entry.slice(1) : `-${entry}`;

export const erase = (entry: Entry): Entry => {
  const shorter = /e[+-]$/.test(entry) ? entry.slice(0, -2) : entry.slice(0, -1);
  return shorter === '' || shorter === '-' ? '0' : shorter;
};

export const valueOf = (entry: Entry): Decimal => settle(decimal(entry.replace(/e[+-]$/, '')));

/** Lee un número pegado, con los separadores del idioma. Null si no es un número. */
export function parsePasted(text: string, thousands: string, point: string): Decimal | null {
  const clean = text.trim().replace('−', '-');
  const [mantissa, ...rest] = clean.split(/e/i) as [string, ...string[]];
  const [whole, ...fraction] = mantissa.split(point) as [string, ...string[]];
  const groups = whole.split(thousands);
  const grouped = groups.length > 1;
  if (grouped && !(/^-?\d{1,3}$/.test(groups[0]!) && groups.slice(1).every((group) => /^\d{3}$/.test(group)))) return null;
  const plain = [[groups.join(''), ...fraction].join('.'), ...rest].join('e');
  return /^-?(\d+(\.\d*)?|\.\d+)(e[+-]?\d{1,5})?$/.test(plain) ? decimal(plain.replace(/^(-?)\./, '$10.')) : null;
}
