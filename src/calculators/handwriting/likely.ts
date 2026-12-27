/** Al leer una foto, si el lector duda entre dos símbolos que se parecen, gana el más corriente. Aprendió de letra a mano, y la de imprenta le despista. */
import type { Token } from './vision';

/** Lo que cree ver, y lo que suele ser. */
const USUAL: Readonly<Record<string, string>> = { '\\chi': 'x', '\\tau': 'x', I: '1' };
/**
 * Hasta cuánto menos probable puede ser, en logaritmos. Medido en fotos simuladas de letra a mano: una I de verdad le saca
 * al 1 más de 4,7 (salvo en una fórmula de 35, que ya se leía mal), y un 1 de imprenta leído como I, de 1,7 a 4,2. Una χ de verdad baja a 2,6.
 */
const CLOSE: Readonly<Record<string, number>> = { '\\chi': 1.5, '\\tau': 4, I: 4.5 };

/** Si es parte de un número con decimales: en 0,96I y en I,5 no hay una letra, sino otra cifra. */
function inDecimals(tokens: readonly Token[], at: number): boolean {
  if (tokens[at + 1]?.label === '.' && /^\d$/.test(tokens[at + 2]?.label ?? '')) return true; // con coma podría ser una lista: I, 5
  let before = at - 1;
  while (/^\d$/.test(tokens[before]?.label ?? '')) before--;
  return before < at - 1 && /^[.,]$/.test(tokens[before]?.label ?? '') && /^\d$/.test(tokens[before - 1]?.label ?? '');
}

export function likelier(tokens: readonly Token[]): readonly Token[] {
  const doubted = new Set(tokens.flatMap(({ label, options }) => {
    const usual = USUAL[label], own = options.find((option) => option.label === label)?.score, other = options.find((option) => option.label === usual)?.score;
    return own !== undefined && other !== undefined && own - other <= CLOSE[label]! ? [label] : [];
  }));
  // En una misma fórmula, lo que se ve igual es lo mismo.
  return tokens.map((token, at) => (doubted.has(token.label) || (token.label === 'I' && inDecimals(tokens, at)) ? { ...token, label: USUAL[token.label]! } : token));
}
