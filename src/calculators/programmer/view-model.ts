import type { View } from '@/ui/hyper';
import type { Base, Width } from './contracts';
import type { State } from './engine';
import type { Token } from './evaluate';
import { operations } from './operations';
import { format, group } from './word';

const show = (value: bigint, base: Base, width: Width): string => group(format(value, base, width), base);

const describe = (tokens: readonly Token[], base: Base, width: Width): string =>
  tokens.map((token) => {
    switch (token.type) {
      case 'number': return show(token.value, base, width);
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
      const items = source.map(({ tokens, value, width }, index) => ({
        text: `${describe(tokens, base, width)} =`, result: show(value, base, width), do: `recall:${index}`,
      }));
      cached = { source, base, items };
    }
    return cached.items;
  }

  return (state) => {
    const { value, base, width } = state;
    const text = show(value, base, width);
    const view: Record<string, unknown> = {
      base, width,
      value: state.error ?? text,
      size: state.error || text.length > 40 ? 's' : text.length > 14 ? 'm' : 'l',
      error: state.error !== null,
      expression: describe(state.tokens, base, width),
      hex: show(value, 16, width), dec: show(value, 10, width), oct: show(value, 8, width), bin: show(value, 2, width),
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
