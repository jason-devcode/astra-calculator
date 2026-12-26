import { describe, expect, it } from 'vitest';
import type { Lang } from '@/core/contracts';
import { translate } from '@/core/translate';
import en from '../i18n/en';
import es from '../i18n/es';
import { initialState, reduce, type Action, type State } from '../model';
import { createPresenter } from '../presenter';

const at = Date.UTC(2026, 11, 26, 12);
const setup = () => {
  const i18n = { lang: 'es' as Lang, t: (key: string, params?: Record<string, string | number>) => translate(i18n.lang === 'es' ? es : en, key, params) };
  const present = createPresenter(i18n, (id) => (id === 'prueba' ? { es: 'Prueba', en: 'Test' }[i18n.lang] : ''));
  return { i18n, view: (state: State, list = false) => present(state, list) as Record<string, any> };
};
const add = (calculator: string, detail?: string): Action =>
  ({ type: 'add', at, calculation: { calculator, expression: '6 × 7 =', result: '42', ...(detail && { detail }) } });

describe('lo que se ve de una hoja', () => {
  it('cada cuenta dice de qué calculadora es, con qué ajustes y cuándo se guardó', () => {
    const { view, i18n } = setup();
    const state = reduce(initialState, add('prueba', 'HEX · QWORD'));
    expect(view(state).entries[0]).toMatchObject({ expression: '6 × 7 =', result: '42', calculated: true });
    expect(view(state).entries[0].about).toMatch(/^Prueba · HEX · QWORD · 26 dic 2026/);
    i18n.lang = 'en';
    expect(view(state).entries[0].about).toMatch(/^Test · HEX · QWORD · Dec 26, 2026/);
  });
  it('si su calculadora ya no existe, la cuenta sigue ahí', () => {
    const { view } = setup();
    expect(view(reduce(initialState, add('borrada'))).entries[0].about).toMatch(/^26 dic 2026/);
  });
  it('se puede reabrir la que trae con qué, mientras exista su calculadora', () => {
    const can = (calculator: string, data?: unknown) =>
      setup().view(reduce(initialState, { type: 'add', at, calculation: { calculator, expression: 'x', result: '', ...(data !== undefined && { data }) } })).entries[0].canReopen;
    expect([can('prueba', {}), can('prueba'), can('borrada', {})]).toEqual([true, false, false]);
  });
  it('escribir una nota no rehace la lista: perdería el foco', () => {
    const { view } = setup();
    const state = reduce(initialState, add('prueba'));
    const before = view(state).entries;
    const id = state.sheets[0]!.entries[0]!.id;
    expect(view(reduce(state, { type: 'note', id, text: 'hola' })).entries).toBe(before);
    expect(view(reduce(state, add('prueba'))).entries).not.toBe(before);
  });
  it('al deshacer vuelve la cuenta con su nota', () => {
    const { view } = setup();
    let state = reduce(initialState, add('prueba'));
    const { id } = state.sheets[0]!.entries[0]!;
    view(state);
    state = reduce(state, { type: 'note', id, text: 'hola' });
    view(state);
    state = reduce(state, { type: 'remove', id });
    expect(view(state)).toMatchObject({ entries: [], undo: true });
    expect(view(reduce(state, { type: 'undo' })).entries[0].note).toBe('hola');
  });
});

it('la lista de hojas dice el nombre y cuántas cuentas y notas hay', () => {
  const { view } = setup();
  let state = reduce(initialState, add('prueba'));
  state = reduce(reduce(state, { type: 'title', text: 'Reforma' }), { type: 'create' });
  expect(view(state, true).sheets.map(({ title, count, current }: any) => [title, count, current])).toEqual([
    ['Hoja sin nombre', 'Vacía', true], ['Reforma', '1', false],
  ]);
  expect(view(state).sheets).toEqual([]); // no se calcula si no se ve
});
