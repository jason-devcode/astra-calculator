import type { I18n } from '@/core/contracts';
import { formatDecimal, localize, type Decimal } from '@/core/decimal';
import type { DecimalOperation, DecimalState, Note } from '@/core/decimal-engine';
import type { Token } from '@/core/flow';
import type { Registry } from '@/core/registry';
import { splitAtCaret } from './caret';
import { displaySize } from './display';
import { historyRow } from './history';
import type { View } from './hyper';

/** Los datos que `Calculator.astro` espera de una calculadora de decimales. Cada una añade los suyos. */
export function createDecimalPresenter<C extends object>(
  operations: Registry<DecimalOperation<C>>,
  i18n: Pick<I18n, 'lang' | 't'>,
): (state: DecimalState<C>) => Record<string, unknown> {
  let cached: { source: DecimalState<C>['history']; exponential: boolean; lang: string; items: View[] } | undefined;

  const local = (text: string): string => localize(text, i18n.t('thousands'), i18n.t('point'));
  const show = (value: Decimal, exponential: boolean): string => local(formatDecimal(value, exponential));

  const explain = ({ from, calls }: Note<C>, exponential: boolean): string =>
    calls.reduce((argument, call) => {
      const op = operations.get(call.id);
      return op.arity === 1 ? (op.write?.(argument, call) ?? `${op.label}(${argument})`) : op.label;
    }, show(from, exponential));

  const describe = (tokens: readonly Token<Decimal, Note<C>>[], exponential: boolean): string =>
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

  function history({ history: source, exponential }: DecimalState<C>): View[] {
    const { lang } = i18n;
    if (cached?.source !== source || cached.exponential !== exponential || cached.lang !== lang) {
      const items = source.map(({ tokens, value }, index) => historyRow(index, `${describe(tokens, exponential)} =`, show(value, exponential)));
      cached = { source, exponential, lang, items };
    }
    return cached.items;
  }

  return (state) => {
    const { value, tokens, note, entry, exponential } = state;
    const text = entry === null ? show(value, exponential) : local(entry);
    const [before, after] = splitAtCaret(text, state.caret, i18n.t('thousands'));
    return {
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
      point: i18n.t('point'),
    };
  };
}
