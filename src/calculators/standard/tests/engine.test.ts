import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Lang } from '@/core/contracts';
import { formatDecimal } from '@/core/decimal';
import type { DecimalAction } from '@/core/decimal-engine';
import { translate } from '@/core/translate';
import { createDecimalPresenter } from '@/ui/decimal-presenter';
import uiEn from '@/ui/i18n/en';
import uiEs from '@/ui/i18n/es';
import { codecs } from '../codecs';
import { initialState, reduce, type State } from '../engine';
import en from '../i18n/en';
import es from '../i18n/es';
import { operations } from '../operations';

const i18n = (lang: Lang) => ({
  lang, t: (key: string, params?: Record<string, string | number>) => translate({ es: { ...uiEs, ...es }, en: { ...uiEn, ...en } }[lang], key, params),
});

/** "12.5 add 30 percent =": números, ids de operación y = < CE AC. */
function press(keys: string, from: State = initialState): State {
  const plain: Record<string, DecimalAction> = { '=': { type: 'equals' }, '<': { type: 'backspace' }, AC: { type: 'clear' }, CE: { type: 'clearEntry' } };
  return keys.split(/\s+/).filter(Boolean).reduce((state, key) => {
    if (plain[key]) return reduce(state, plain[key]);
    if (/^[\d.]+$/.test(key)) return [...key].reduce((s, c) => reduce(s, c === '.' ? { type: 'point' } : { type: 'digit', digit: Number(c) }), state);
    return reduce(state, { type: 'operation', id: key });
  }, from);
}
const run = (keys: string): string => {
  const state = press(keys);
  return state.error ?? formatDecimal(state.value);
};
const view = (keys: string, lang: Lang = 'es') => createDecimalPresenter(operations, i18n(lang))(press(keys));

describe('cuentas', () => {
  it.each([
    ['0.1 add 0.2 =', '0.3'], ['1 div 3 mul 3 =', '1'], ['100 sub 10 sub 5 =', '85'],
    ['2 add 3 mul 4 =', '14'], // la multiplicación va antes, como en papel
    ['9 sqrt', '3'], ['12 square', '144'], ['8 inverse', '0.125'], ['5 mul neg 3 =', '-15'], ['5 add 3 = =', '11'],
    ['1234 mul 3 sub 2468 =', '1234'],
  ])('%s → %s', (keys, expected) => expect(run(keys)).toBe(expected));
  it.each([['5 div 0 =', 'divideByZero'], ['0 inverse', 'divideByZero'], ['4 neg sqrt', 'domain']])('%s → %s', (keys, code) => expect(run(keys)).toBe(code));
});

describe('porcentaje', () => {
  it.each([
    ['50 percent', '0.5'], // solo: tanto por ciento de uno
    ['200 add 10 percent', '20'], ['200 add 10 percent =', '220'], // propina
    ['80 sub 25 percent =', '60'], // descuento
    ['200 mul 10 percent =', '20'], ['20 div 50 percent =', '40'],
    ['100 add 200 add 10 percent =', '330'], // de lo acumulado, 300
    ['100 add 50 mul 10 percent =', '105'], // multiplica al 50, no al total
    ['19.99 sub 15 percent =', '16.9915'],
  ])('%s → %s', (keys, expected) => expect(run(keys)).toBe(expected));
  it('subir y bajar el mismo porcentaje no vuelve al principio', () => {
    const amount = fc.integer({ min: 1, max: 100_000 });
    return fc.assert(fc.property(amount, fc.integer({ min: 1, max: 99 }), (a, p) => {
      // a·(1+p/100)·(1−p/100) = a·(10000 − p²)/10000, en enteros exactos
      expect(run(`${a} add ${p} percent = sub ${p} percent =`)).toBe(run(`${a * (10_000 - p * p)} div 10000 =`));
    }));
  });
  it('se escribe como se dice', () => {
    expect(view('200 add 10 percent')['expression']).toBe('200 + 10%');
    expect(view('200 add 10 percent =')['history']).toMatchObject([{ text: '200 + 10% =', result: '220' }]);
  });
});

it('se guarda y vuelve igual', () => {
  const { history } = press('200 add 10 percent = 9 sqrt add 1 =');
  expect(codecs.history.decode(JSON.parse(JSON.stringify(codecs.history.encode(history))))).toEqual(history);
});

it('toda operación tiene nombre en los dos idiomas', () => {
  for (const lang of ['es', 'en'] as const) {
    expect(operations.all().map(({ id }) => `op.${id}`).filter((key) => i18n(lang).t(key) === key)).toEqual([]);
  }
});

it('ninguna secuencia de teclas rompe el estado', () => {
  const action: fc.Arbitrary<DecimalAction> = fc.oneof(
    fc.record({ type: fc.constant('digit' as const), digit: fc.nat(9) }),
    fc.record({ type: fc.constant('operation' as const), id: fc.constantFrom(...operations.all().map(({ id }) => id)) }),
    fc.constantFrom<DecimalAction[]>({ type: 'equals' }, { type: 'backspace' }, { type: 'clearEntry' }, { type: 'point' }),
    fc.record({ type: fc.constant('caret' as const), after: fc.integer({ min: -2, max: 30 }) }),
  );
  return fc.assert(fc.property(fc.array(action, { maxLength: 40 }), (actions) => {
    const state = actions.reduce(reduce, initialState);
    expect(String(createDecimalPresenter(operations, i18n('es'))(state)['value'])).not.toMatch(/NaN|undefined|Infinity/);
    expect(formatDecimal(press('AC 2 add 3 =', state).value)).toBe('5');
  }));
});
