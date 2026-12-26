import type { I18n } from '@/core/contracts';
import { formatDecimal, localize, type Decimal } from '@/core/decimal';
import type { Token } from '@/core/flow';
import { splitAtCaret } from '@/ui/caret';
import { displaySize } from '@/ui/display';
import type { View } from '@/ui/hyper';
import type { Note } from '@/core/decimal-engine';
import type { Context } from './contracts';
import type { State } from './engine';
import { operations, slots, visible } from './operations';

/** Traduce el estado a los datos planos que consumen los atributos `data-*` de View.astro. */
export function createPresenter(i18n: Pick<I18n, 'lang' | 't'>): (state: State) => View {
  let cached: { source: State['history']; exponential: boolean; lang: string; items: View[] } | undefined;

  const local = (text: string): string => localize(text, i18n.t('thousands'), i18n.t('point'));
  const show = (value: Decimal, exponential: boolean): string => local(formatDecimal(value, exponential));

  const explain = ({ from, calls }: Note<Context>, exponential: boolean): string =>
    calls.reduce((argument, { id, ...context }) => {
      const op = operations.get(id);
      return op.arity === 1 ? (op.write?.(argument, context) ?? `${op.label}(${argument})`) : op.label;
    }, show(from, exponential));

  const describe = (tokens: readonly Token<Decimal, Note<Context>>[], exponential: boolean): string =>
    tokens.map((token) => {
      switch (token.type) {
        case 'number': return token.note ? explain(token.note, exponential) : show(token.value, exponential);
        case 'operator': {
          const op = operations.get(token.id);
          return (op.arity === 2 && op.infix) || op.label;
        }
        case 'open': return '(';
        case 'close': return ')';
      }
    }).join(' ');

  function history({ history: source, exponential }: State): View[] {
    const { lang } = i18n;
    if (cached?.source !== source || cached.exponential !== exponential || cached.lang !== lang) {
      const items = source.map(({ tokens, value }, index) => ({
        text: `${describe(tokens, exponential)} =`, result: show(value, exponential), do: `recall:${index}`,
      }));
      cached = { source, exponential, lang, items };
    }
    return cached.items;
  }

  return (state) => {
    const { value, tokens, note, entry, exponential } = state;
    const text = entry === null ? show(value, exponential) : local(entry);
    const [before, after] = splitAtCaret(text, state.caret, i18n.t('thousands'));
    const view: Record<string, unknown> = {
      before, after,
      value: state.error ? i18n.t(`error.${state.error}`) : text,
      size: displaySize(text),
      error: state.error !== null,
      notice: '',
      expression: [describe(tokens, exponential), note && explain(note, exponential)].filter(Boolean).join(' '),
      memory: state.memory !== null,
      memoryValue: state.memory === null ? '' : show(state.memory, exponential),
      history: history(state),
      hasHistory: state.history.length > 0,
      angle: state.angle,
      notation: exponential ? 'scientific' : 'normal',
      second: state.second,
      hyperbolic: state.hyperbolic,
      point: i18n.t('point'),
    };
    for (const slot of slots) view[`key-${slot.id}`] = visible(slot, state.second, state.hyperbolic).id;
    return view;
  };
}
