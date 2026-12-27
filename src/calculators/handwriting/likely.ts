/** Al leer una foto, si el lector duda entre dos símbolos que se parecen, gana el más corriente. Aprendió de letra a mano, y la de imprenta le despista. */
import type { Token } from './vision';

/** Lo que cree ver, y lo que suele ser. */
const USUAL: Readonly<Record<string, string>> = { '\\chi': 'x', '\\tau': 'x', I: '1' };
/** Hasta cuánto menos probable puede ser, en logaritmos: e elevado a 1,5 es unas cuatro veces y media. */
const CLOSE = 1.5;

/** Si va detrás de unos decimales: en 0,96I no hay una letra, sino otra cifra. */
function inDecimals(tokens: readonly Token[], at: number): boolean {
  let before = at - 1;
  while (/^\d$/.test(tokens[before]?.label ?? '')) before--;
  return before < at - 1 && /^[.,]$/.test(tokens[before]?.label ?? '') && /^\d$/.test(tokens[before - 1]?.label ?? '');
}

export function likelier(tokens: readonly Token[]): readonly Token[] {
  const doubted = new Set(tokens.flatMap(({ label, options }) => {
    const usual = USUAL[label], own = options.find((option) => option.label === label)?.score, other = options.find((option) => option.label === usual)?.score;
    return own !== undefined && other !== undefined && own - other <= CLOSE ? [label] : [];
  }));
  // En una misma fórmula, lo que se ve igual es lo mismo.
  return tokens.map((token, at) => (doubted.has(token.label) || (token.label === 'I' && inDecimals(tokens, at)) ? { ...token, label: USUAL[token.label]! } : token));
}
