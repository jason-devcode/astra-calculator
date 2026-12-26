import type { I18n } from '@/core/contracts';
import type { Token } from '@/core/flow';
import { displaySize } from '@/ui/display';
import type { View } from '@/ui/hyper';
import type { Base, Env, Width } from './contracts';
import type { State } from './engine';
import { operations } from './operations';
import { format, group, wrap } from './word';

/** Cómo leer los bits: ancho y signo. */
type Reading = Pick<Env, 'width' | 'signed'>;

const NAMES: Record<Width, string> = { 8: 'BYTE', 16: 'WORD', 32: 'DWORD', 64: 'QWORD' };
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
      const items = source.map((entry, index) => ({
        text: `${describe(entry.tokens, base, entry)} =`, result: show(entry.value, base, entry), do: `recall:${index}`,
      }));
      cached = { source, base, lang, items };
    }
    return cached.items;
  }

  return (state) => {
    const { value, base, width } = state;
    const text = show(value, base, state);
    const view: Record<string, unknown> = {
      base, width,
      sign: state.signed ? 'signed' : 'unsigned',
      value: state.error ? i18n.t(`error.${state.error}`) : text,
      size: displaySize(text),
      error: state.error !== null,
      notice: state.outOfRange ? range(state) : '',
      expression: state.outOfRange ? '' : describe(state.tokens, base, state), // el aviso ocupa su sitio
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
