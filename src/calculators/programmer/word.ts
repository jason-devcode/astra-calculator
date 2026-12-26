import type { Base, Width, Word } from './contracts';

export const wrap = (n: bigint, width: Width): Word => BigInt.asUintN(width, n);
export const signed = (word: Word, width: Width): bigint => BigInt.asIntN(width, word);
/** El número que representa un patrón según la lectura elegida. */
export const read = (word: Word, env: { readonly width: Width; readonly signed: boolean }): bigint =>
  env.signed ? signed(word, env.width) : word;
/** Cambia de ancho como un `cast` de C: extiende el signo (o ceros, sin signo) o trunca. */
export const resize = (word: Word, from: Width, to: Width, isSigned = true): Word =>
  wrap(read(word, { width: from, signed: isSigned }), to);

export const format = (word: Word, base: Base, width: Width, isSigned = true): string =>
  (base === 10 ? read(word, { width, signed: isSigned }) : word).toString(base).toUpperCase();

const GROUPS: Record<Base, readonly [size: number, separator: string]> = {
  2: [4, ' '], 8: [3, ' '], 10: [3, '.'], 16: [4, ' '],
};

/** Agrupa dígitos para leerlos mejor; en binario completa el primer nibble. */
export function group(text: string, base: Base): string {
  const [size, separator] = GROUPS[base];
  const sign = text.startsWith('-') ? '-' : '';
  let digits = text.slice(sign.length);
  if (base === 2 && digits !== '0') digits = digits.padStart(Math.ceil(digits.length / 4) * 4, '0');
  const head = digits.length % size;
  const parts = head ? [digits.slice(0, head)] : [];
  for (let i = head; i < digits.length; i += size) parts.push(digits.slice(i, i + size));
  return sign + parts.join(separator);
}

const DIGITS: Record<Base, readonly [prefix: string, digits: RegExp]> = {
  2: ['0b', /^-?[01]+$/], 8: ['0o', /^-?[0-7]+$/], 10: ['', /^-?\d+$/], 16: ['0x', /^-?[\da-f]+$/],
};

/** Lee un número pegado, con prefijo y separadores opcionales. Null si no es un entero de esa base. */
export function parseNumber(text: string, base: Base): bigint | null {
  const [prefix, valid] = DIGITS[base];
  let clean = text.trim().toLowerCase().replace(/[\s_]/g, '');
  if (base === 10 && /^-?\d{1,3}(\.\d{3})+$/.test(clean)) clean = clean.replaceAll('.', '');
  if (prefix) clean = clean.replace(prefix, '');
  if (!valid.test(clean)) return null;
  const magnitude = BigInt(prefix + clean.replace('-', ''));
  return clean.startsWith('-') ? -magnitude : magnitude;
}
