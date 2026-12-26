import type { View } from '@/ui/hyper';
import type { Base, Env } from './contracts';
import type { State } from './engine';
import type { Token } from './evaluate';
import { operations } from './operations';
import { format, group } from './word';

/** Cómo leer los bits: ancho y signo. */
type Reading = Pick<Env, 'width' | 'signed'>;

const show = (value: bigint, base: Base, { width, signed }: Reading): string => group(format(value, base, width, signed), base);

const describe = (tokens: readonly Token[], base: Base, reading: Reading): string =>
  tokens.map((token) => {
    switch (token.type) {
      case 'number': return show(token.value, base, reading);
      case 'operator': return operations.get(token.id).label;
      case 'open': return '(';
      case 'close': return ')';
    }
  }).join(' ');

const BIT = Array.from({ length: 64 }, (_, i) => `b${i}`);
const IN_WIDTH = Array.from({ length: 64 }, (_, i) => `w${i}`);

/** Traduce el estado a los datos planos que consumen los atributos `data-*` de View.astro. */
export function createPresenter(): (state: State) => View {
  let cached: { source: State['history']; base: Base; items: View[] } | undefined;

  function history({ history: source, base }: State): View[] {
    if (cached?.source !== source || cached.base !== base) {
      const items = source.map((entry, index) => ({
        text: `${describe(entry.tokens, base, entry)} =`, result: show(entry.value, base, entry), do: `recall:${index}`,
      }));
      cached = { source, base, items };
    }
    return cached.items;
  }

  return (state) => {
    const { value, base, width } = state;
    const text = show(value, base, state);
    const view: Record<string, unknown> = {
      base, width,
      signed: state.signed,
      signName: state.signed ? 'Signo' : 'Sin signo',
      value: state.error ?? text,
      size: state.error || text.length > 40 ? 's' : text.length > 14 ? 'm' : 'l',
      error: state.error !== null,
      notice: state.notice,
      expression: state.notice ? '' : describe(state.tokens, base, state), // el aviso ocupa su sitio
      hex: show(value, 16, state), dec: show(value, 10, state), oct: show(value, 8, state), bin: show(value, 2, state),
      memory: state.memory !== null,
      history: history(state),
      hasHistory: state.history.length > 0,
    };
    for (let d = 0; d < 16; d++) view[`d${d}`] = d < base;
    const bits = value.toString(2).padStart(64, '0');
    for (let i = 0; i < 64; i++) {
      view[BIT[i]!] = bits[63 - i] === '1' ? 1 : 0;
      view[IN_WIDTH[i]!] = i < width;
    }
    return view;
  };
}
