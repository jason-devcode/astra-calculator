import type { I18n, Lang } from '@/core/contracts';
import { formatDecimal } from '@/core/decimal';
import { translate } from '@/core/translate';
import uiEn from '@/ui/i18n/en';
import uiEs from '@/ui/i18n/es';
import type { Angle } from '../contracts';
import { initialState, reduce, type State } from '../engine';
import en from '../i18n/en';
import es from '../i18n/es';

export const i18n = (lang: Lang): Pick<I18n, 'lang' | 't'> => ({
  lang, t: (key, params) => translate({ es: { ...uiEs, ...es }, en: { ...uiEn, ...en } }[lang], key, params),
});

/** Pulsa teclas escritas como texto: "12.5 add 30 sin =". Números, ids de operación y ( ) = < CE AC EXP. */
export function press(keys: string, from: State): State {
  return keys.split(/\s+/).filter(Boolean).reduce((state, key) => {
    switch (key) {
      case '=': return reduce(state, { type: 'equals' });
      case '(': return reduce(state, { type: 'open' });
      case ')': return reduce(state, { type: 'close' });
      case '<': return reduce(state, { type: 'backspace' });
      case 'AC': return reduce(state, { type: 'clear' });
      case 'CE': return reduce(state, { type: 'clearEntry' });
      case 'EXP': return reduce(state, { type: 'exponent' });
    }
    if (/^[\d.]+$/.test(key)) {
      return [...key].reduce((s, c) => reduce(s, c === '.' ? { type: 'point' } : { type: 'digit', digit: Number(c) }), state);
    }
    return reduce(state, { type: 'operation', id: key });
  }, from);
}

export const start = (angle: Angle = 'deg'): State => ({ ...initialState, angle });

export const run = (keys: string, angle: Angle = 'deg'): string => {
  const state = press(keys, start(angle));
  return state.error ?? formatDecimal(state.value);
};
