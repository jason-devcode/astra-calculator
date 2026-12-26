import { describe, expect, it } from 'vitest';
import { reduce } from '../engine';
import { operations } from '../operations';
import { createPresenter } from '../view-model';
import { parseNumber } from '../word';
import { i18n, press, start } from './helpers';

describe('vista', () => {
  it('muestra las cuatro bases a la vez y la expresión en la base activa', () => {
    const view = createPresenter(i18n('es'))(press('FF add 1', start(16)));
    expect(view).toMatchObject({ value: '1', hex: '1', dec: '1', oct: '1', bin: '0001', expression: 'FF +' });
  });
  it('habilita solo los dígitos de la base', () => {
    const view = createPresenter(i18n('es'))(start(8));
    expect([view['d7'], view['d8'], view['d15']]).toEqual([true, false, false]);
  });
  it('expone cada bit y marca los que quedan fuera del ancho', () => {
    const view = createPresenter(i18n('es'))(press('5', start(10, 8)));
    expect([view['b0'], view['b1'], view['b2'], view['w7'], view['w8']]).toEqual([1, 0, 1, true, false]);
  });
  it('el historial se lee en la base actual y con el ancho con que se calculó', () => {
    const present = createPresenter(i18n('es'));
    let state = press('250 add 10 =', start(10, 16));
    state = reduce(reduce(state, { type: 'width', width: 8 }), { type: 'base', base: 16 });
    expect(present(state)['history']).toEqual([{ text: 'FA + A =', result: '104', detail: 'HEX · WORD', recall: 'recall:0', keep: 'keep:0' }]);
  });
  it('el historial conserva la lectura con que se calculó', () => {
    const state = reduce(press('250 add 5 =', start(10, 8, false)), { type: 'sign', signed: true });
    const view = createPresenter(i18n('es'))(state);
    expect(view['history']).toEqual([{ text: '250 + 5 =', result: '255', detail: 'DEC · BYTE', recall: 'recall:0', keep: 'keep:0' }]);
    expect(view).toMatchObject({ dec: '-1', sign: 'signed' });
  });
  it('al cambiar de idioma rehace el historial con sus separadores', () => {
    let lang: 'es' | 'en' = 'es';
    const present = createPresenter({ get lang() { return lang; }, t: (key, params) => i18n(lang).t(key, params) });
    const state = press('1000 add 1 =', start());
    expect(present(state)['history']).toMatchObject([{ result: '1.001' }]);
    lang = 'en';
    expect(present(state)['history']).toMatchObject([{ result: '1,001' }]);
  });
  it('explica cada error en los dos idiomas', () => {
    const failed = press('1 div 0 =', start());
    expect(createPresenter(i18n('es'))(failed)['value']).toBe('No se puede dividir por cero');
    expect(createPresenter(i18n('en'))(failed)['value']).toBe('Cannot divide by zero');
  });
  it('no rehace el historial si no cambia', () => {
    const present = createPresenter(i18n('es'));
    const state = press('1 add 1 =', start());
    expect(present(press('5', state))['history']).toBe(present(state)['history']);
  });
});

it('toda operación tiene nombre en los dos idiomas', () => {
  for (const lang of ['es', 'en'] as const) {
    const missing = operations.all().map(({ id }) => `op.${id}`).filter((key) => i18n(lang).t(key) === key);
    expect(missing).toEqual([]);
  }
});

describe('pegar números', () => {
  it.each([
    ['0xFF', 16, 255n], ['ff12 345a', 16, 0xff12345an], ['0b1010_1010', 2, 170n], ['-1.234', 10, -1234n], [' 42 ', 10, 42n],
  ] as const)('%s en base %i', (text, base, expected) => expect(parseNumber(text, base, '.')).toBe(expected));
  it.each([['1.5', 10], ['12', 2], ['hola', 10], ['', 10], ['0x1F', 10]] as const)('rechaza %s en base %i', (text, base) =>
    expect(parseNumber(text, base, '.')).toBeNull());
  it('en inglés los millares van con coma', () => {
    expect(parseNumber('1,234,567', 10, ',')).toBe(1234567n);
    expect(parseNumber('1.234', 10, ',')).toBeNull();
    expect(createPresenter(i18n('en'))(press('1234567', start()))['dec']).toBe('1,234,567');
  });
  it('si no cabe, avisa y conserva lo que había', () => {
    const before = press('7', start(10, 8));
    expect(reduce(before, { type: 'enter', value: 255n })).toMatchObject({ value: 7n, outOfRange: true });
    expect(reduce(before, { type: 'enter', value: -128n })).toMatchObject({ value: 0x80n, outOfRange: false });
  });
  it('sin signo o en HEX, 255 cabe en 8 bits y -1 no', () => {
    expect(reduce(start(10, 8, false), { type: 'enter', value: 255n }).value).toBe(255n);
    expect(reduce(start(16, 8), { type: 'enter', value: 255n }).value).toBe(255n);
    expect(reduce(start(10, 8, false), { type: 'enter', value: -1n }).outOfRange).toBe(true);
  });
});
