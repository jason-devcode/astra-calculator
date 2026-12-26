import { decimal, DISPLAY_DIGITS, settle, type Decimal } from './decimal';

/**
 * El número tal como se está escribiendo: `-12.50e+3`. Se guarda como texto porque
 * `1.50` y `1.5` valen lo mismo pero no se ven igual.
 */
export type Entry = string;

/** Si el texto es un número a medio escribir, por ejemplo al recuperarlo. */
export const isEntry = (text: unknown): text is Entry => typeof text === 'string' && text.length <= 60 && VALID.test(text);

const VALID = /^-?\d+(\.\d*)?(e[+-]\d{0,4})?$/;

/** Quita ceros sobrantes y repone el que falte delante de la coma. */
const tidy = (entry: Entry): Entry =>
  entry.replace(/^(-?)(?=\.|e|$)/, '$10').replace(/^(-?)0+(?=\d)/, '$1').replace(/(e[+-])0+(?=\d)/, '$1');

const split = (entry: Entry, after: number): readonly [left: string, right: string] =>
  [entry.slice(0, entry.length - after), entry.slice(entry.length - after)];

/** Cifras que puede haber a la derecha del cursor. A la izquierda del signo no se escribe. */
export const caretLimit = (entry: Entry): number => (/^-?0$/.test(entry) ? 0 : entry.replace(/^-/, '').length);

/** Inserta una cifra o el punto dejando `after` caracteres a la derecha. Si no se puede, no cambia. */
export function insert(entry: Entry, after: number, char: string): Entry {
  const [left, right] = split(entry, after);
  const next = tidy(left + char + right);
  const significant = next.replace(/e.*/, '').replace(/[-.]/g, '').replace(/^0+/, '');
  const [whole] = next.split('e') as [string];
  const grows = !entry.startsWith(whole);
  return VALID.test(next) && !(grows && significant.length > DISPLAY_DIGITS) ? next : entry;
}

/** Borra lo que hay a la izquierda del cursor. El exponente se quita entero al borrar su signo. */
export function erase(entry: Entry, after: number): Entry {
  const [left, right] = split(entry, after);
  if (left === '') return entry;
  const next = tidy(/e[+-]?$/.test(left) ? left.replace(/e[+-]?$/, '') : left.slice(0, -1) + right);
  return next === '-0' ? '0' : next;
}

export const startExponent = (entry: Entry): Entry => (entry.includes('e') ? entry : `${entry}e+`);

/** Cambia el signo de la parte donde está el cursor. */
export function flipSign(entry: Entry, after: number): Entry {
  const exponent = /e.*/.exec(entry)?.[0].length ?? 0;
  if (after < exponent) return entry.replace(/e([+-])/, (_, sign: string) => (sign === '+' ? 'e-' : 'e+'));
  return entry.startsWith('-') ? entry.slice(1) : `-${entry}`;
}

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
