import type { Option } from './layout';
import { largeOf, smallOf, textOf } from './symbols';

const CHOICES = 3;

/** Por debajo de esta probabilidad se subraya: conviene mirarlo. */
const SURE = 0.6;
export const isDoubtful = (options: readonly Option[]): boolean => options[0]!.score < Math.log(SURE);

/** Otras lecturas de un símbolo. Su gemelo de otro tamaño va siempre: es lo que más se confunde. */
export function choicesFor(options: readonly Option[]): { readonly text: string; readonly action: string }[] {
  const [first, ...rest] = options.map(({ label }) => label);
  const small = smallOf(first!);
  const twin = small && (small === first ? largeOf(small) : small);
  const labels = [...new Set([first!, ...(twin ? [twin] : []), ...rest])].slice(0, CHOICES + 1);
  return labels.map((label) => ({ text: textOf(label), action: `fix:${label}` }));
}
