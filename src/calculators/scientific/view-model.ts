import type { I18n } from '@/core/contracts';
import { formatDecimal, localize, type Decimal } from '@/core/decimal';
import type { Token } from '@/core/flow';
import { splitAtCaret } from '@/ui/caret';
import { displaySize } from '@/ui/display';
import type { View } from '@/ui/hyper';
import type { Angle } from './contracts';
import type { Note, State } from './engine';
import { operations, slots, visible } from './operations';

const UNITS: Record<Angle, string> = { deg: '°', rad: '', grad: 'ᵍ' };

/** Traduce el estado a los datos planos que consumen los atributos `data-*` de View.astro. */
export function createPresenter(i18n: Pick<I18n, 'lang' | 't'>): (state: State) => View {
  let cached: { source: State['history']; scientific: boolean; lang: string; items: View[] } | undefined;

  const local = (text: string): string => localize(text, i18n.t('thousands'), i18n.t('point'));
  const show = (value: Decimal, scientific: boolean): string => local(formatDecimal(value, scientific));

  const explain = ({ from, calls }: Note, scientific: boolean): string =>
    calls.reduce((argument, { id, angle }) => {
      const op = operations.get(id);
      if (op.arity !== 1) return op.label;
      const text = op.angular ? argument + UNITS[angle] : argument;
      return op.write?.(text) ?? `${op.label}(${text})`;
    }, show(from, scientific));

  const describe = (tokens: readonly Token<Decimal, Note>[], scientific: boolean): string =>
    tokens.map((token) => {
      switch (token.type) {
        case 'number': return token.note ? explain(token.note, scientific) : show(token.value, scientific);
        case 'operator': {
          const op = operations.get(token.id);
          return (op.arity === 2 && op.infix) || op.label;
        }
        case 'open': return '(';
        case 'close': return ')';
      }
    }).join(' ');

  function history({ history: source, scientific }: State): View[] {
    const { lang } = i18n;
    if (cached?.source !== source || cached.scientific !== scientific || cached.lang !== lang) {
      const items = source.map(({ tokens, value }, index) => ({
        text: `${describe(tokens, scientific)} =`, result: show(value, scientific), do: `recall:${index}`,
      }));
      cached = { source, scientific, lang, items };
    }
    return cached.items;
  }

  return (state) => {
    const { value, tokens, note, entry, scientific } = state;
    const text = entry === null ? show(value, scientific) : local(entry);
    const [before, after] = splitAtCaret(text, state.caret, i18n.t('thousands'));
    const view: Record<string, unknown> = {
      before, after,
      value: state.error ? i18n.t(`error.${state.error}`) : text,
      size: displaySize(text),
      error: state.error !== null,
      notice: '',
      expression: [describe(tokens, scientific), note && explain(note, scientific)].filter(Boolean).join(' '),
      memory: state.memory !== null,
      memoryValue: state.memory === null ? '' : show(state.memory, scientific),
      history: history(state),
      hasHistory: state.history.length > 0,
      angle: state.angle,
      notation: scientific ? 'scientific' : 'normal',
      second: state.second,
      hyperbolic: state.hyperbolic,
      point: i18n.t('point'),
    };
    for (const slot of slots) view[`key-${slot.id}`] = visible(slot, state.second, state.hyperbolic).id;
    return view;
  };
}
