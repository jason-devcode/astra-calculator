import type { I18n, Lang } from '@/core/contracts';
import { translate } from '@/core/translate';
import type { Base, Width } from '../contracts';
import { initialState, reduce, type State } from '../engine';
import uiEn from '@/ui/i18n/en';
import uiEs from '@/ui/i18n/es';
import en from '../i18n/en';
import es from '../i18n/es';
import { format } from '../word';

export const i18n = (lang: Lang): Pick<I18n, 'lang' | 't'> => ({ lang, t: (key, params) => translate({ es: { ...uiEs, ...es }, en: { ...uiEn, ...en } }[lang], key, params) });

/**
 * Pulsa teclas escritas como texto: "FF and F =".
 * Los dígitos van juntos; el resto son ids de operación o ( ) = C CE < (retroceso).
 */
export function press(keys: string, from: State): State {
  return keys.split(/\s+/).filter(Boolean).reduce((state, key) => {
    switch (key) {
      case '=': return reduce(state, { type: 'equals' });
      case '(': return reduce(state, { type: 'open' });
      case ')': return reduce(state, { type: 'close' });
      case '<': return reduce(state, { type: 'backspace' });
      case 'AC': return reduce(state, { type: 'clear' });
      case 'CE': return reduce(state, { type: 'clearEntry' });
    }
    if (/^[0-9A-F]+$/.test(key)) {
      return [...key].reduce((s, d) => reduce(s, { type: 'digit', digit: parseInt(d, 16) }), state);
    }
    return reduce(state, { type: 'operation', id: key });
  }, from);
}

export const start = (base: Base = 10, width: Width = 64, signed = true): State => ({ ...initialState, base, width, signed });

export const run = (keys: string, base: Base = 10, width: Width = 64, signed = true): string => {
  const state = press(keys, start(base, width, signed));
  return state.error ?? format(state.value, base, width, signed);
};
