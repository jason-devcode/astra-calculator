import type { I18n } from '@/core/contracts';
import type { Token } from '@/core/flow';
import { splitAtCaret } from '@/ui/caret';
import { displaySize } from '@/ui/display';
import { historyRow } from '@/ui/history';
import type { View } from '@/ui/hyper';
import type { Base, Env, Width } from './contracts';
import type { State } from './engine';
import { operations } from './operations';
import { format, group, wrap } from './word';

/** Cómo leer los bits: ancho y signo. */
type Reading = Pick<Env, 'width' | 'signed'>;

const NAMES: Record<Width, string> = { 8: 'BYTE', 16: 'WORD', 32: 'DWORD', 64: 'QWORD' };
const BASE_NAMES: Record<Base, string> = { 2: 'BIN', 8: 'OCT', 10: 'DEC', 16: 'HEX' };
const superscript = (n: number): string => [...String(n)].map((digit) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(digit)]).join('');

const BIT = Array.from({ length: 64 }, (_, i) => `b${i}`);
const IN_WIDTH = Array.from({ length: 64 }, (_, i) => `w${i}`);

/** Traduce el estado a los datos planos que consumen los atributos `data-*` de View.astro. */
export function createPresenter(i18n: Pick<I18n, 'lang' | 't'>): (state: State) => View {
  let cached: { source: State['history']; base: Base; lang: string; items: View[] } | undefined;

  const show = (value: bigint, base: Base, { width, signed }: Reading): string =>
    group(format(value, base, width, signed), base, i18n.t('thousands'));

  const describe = (tokens: readonly Token<bigint>[], base: Base, reading: Reading): string =>
    tokens.map((token) => {
      switch (token.type) {
        case 'number': return show(token.value, base, reading);
        case 'operator': return operations.get(token.id).label;
        case 'open': return '(';
        case 'close': return ')';
      }
    }).join(' ');

  // La expresión solo cambia con los operadores, no con cada cifra.
  let expression: { tokens: State['tokens']; key: string; text: string } | undefined;
  function describePending(state: State): string {
    const key = `${state.base} ${state.width} ${state.signed} ${i18n.lang}`;
    if (expression?.tokens !== state.tokens || expression.key !== key) {
      expression = { tokens: state.tokens, key, text: describe(state.tokens, state.base, state) };
    }
    return expression.text;
  }

  /** Qué números caben. Con 32 y 64 bits, las potencias se leen mejor que diez o veinte cifras. */
  function range({ base, width, signed }: State): string {
    const word = NAMES[width];
    if (base !== 10) return i18n.t('notice.bits', { word, bits: width });
    const exponent = signed ? width - 1 : width;
    const limit = (offset: number) => width > 16
      ? `2${superscript(exponent)}${offset ? `−${offset}` : ''}`
      : group(String(2 ** exponent - offset), 10, i18n.t('thousands'));
    return i18n.t(signed ? 'notice.signed' : 'notice.unsigned', { word, min: signed ? `−${limit(0)}` : 0, max: limit(1) });
  }

  function history({ history: source, base }: State): View[] {
    const { lang } = i18n;
    if (cached?.source !== source || cached.base !== base || cached.lang !== lang) {
      const items = source.map((entry, index) => historyRow(
        index, `${describe(entry.tokens, base, entry)} =`, show(entry.value, base, entry), `${BASE_NAMES[base]} · ${NAMES[entry.width]}`,
      ));
      cached = { source, base, lang, items };
    }
    return cached.items;
  }

  return (state) => {
    const { value, base, width } = state;
    const text = state.minus ? '-0' : show(value, base, state);
    const [before, after] = splitAtCaret(text, state.caret, i18n.t('thousands'));
    const view: Record<string, unknown> = {
      before, after,
      base, width,
      sign: state.signed ? 'signed' : 'unsigned',
      value: state.error ? i18n.t(`error.${state.error}`) : text,
      size: displaySize(text),
      error: state.error !== null,
      notice: state.outOfRange ? range(state) : '',
      expression: state.outOfRange ? '' : describePending(state), // el aviso ocupa su sitio
      hex: show(value, 16, state), dec: show(value, 10, state), oct: show(value, 8, state), bin: show(value, 2, state),
      memory: state.memory !== null,
      memoryValue: state.memory === null ? '' : show(wrap(state.memory, width), base, state),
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
