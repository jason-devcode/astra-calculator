import { describe, expect, it } from 'vitest';
import { reduce } from '../engine';
import { createPresenter } from '../view-model';
import { parseNumber } from '../word';
import { press, start } from './helpers';

describe('vista', () => {
  it('muestra las cuatro bases a la vez y la expresión en la base activa', () => {
    const view = createPresenter()(press('FF add 1', start(16)));
    expect(view).toMatchObject({ value: '1', hex: '1', dec: '1', oct: '1', bin: '0001', expression: 'FF +' });
  });
  it('habilita solo los dígitos de la base', () => {
    const view = createPresenter()(start(8));
    expect([view['d7'], view['d8'], view['d15']]).toEqual([true, false, false]);
  });
  it('expone cada bit y marca los que quedan fuera del ancho', () => {
    const view = createPresenter()(press('5', start(10, 8)));
    expect([view['b0'], view['b1'], view['b2'], view['w7'], view['w8']]).toEqual([1, 0, 1, true, false]);
  });
  it('el historial se lee en la base actual y con el ancho con que se calculó', () => {
    const present = createPresenter();
    let state = press('250 add 10 =', start(10, 16));
    state = reduce(reduce(state, { type: 'width', width: 8 }), { type: 'base', base: 16 });
    expect(present(state)['history']).toEqual([{ text: 'FA + A =', result: '104', do: 'recall:0' }]);
  });
  it('el historial conserva la lectura con que se calculó', () => {
    const state = reduce(press('250 add 5 =', start(10, 8, false)), { type: 'sign', signed: true });
    const view = createPresenter()(state);
    expect(view['history']).toEqual([{ text: '250 + 5 =', result: '255', do: 'recall:0' }]);
    expect(view).toMatchObject({ dec: '-1', sign: 'signed' });
  });
  it('no rehace el historial si no cambia', () => {
    const present = createPresenter();
    const state = press('1 add 1 =', start());
    expect(present(press('5', state))['history']).toBe(present(state)['history']);
  });
});

describe('pegar números', () => {
  it.each([
    ['0xFF', 16, 255n], ['ff12 345a', 16, 0xff12345an], ['0b1010_1010', 2, 170n], ['-1.234', 10, -1234n], [' 42 ', 10, 42n],
  ] as const)('%s en base %i', (text, base, expected) => expect(parseNumber(text, base)).toBe(expected));
  it.each([['1.5', 10], ['12', 2], ['hola', 10], ['', 10], ['0x1F', 10]] as const)('rechaza %s en base %i', (text, base) =>
    expect(parseNumber(text, base)).toBeNull());
  it('si no cabe, avisa y conserva lo que había', () => {
    const before = press('7', start(10, 8));
    expect(reduce(before, { type: 'enter', value: 255n })).toMatchObject({ value: 7n, notice: 'BYTE con signo: de −128 a 127' });
    expect(reduce(before, { type: 'enter', value: -128n })).toMatchObject({ value: 0x80n, notice: null });
  });
  it('sin signo o en HEX, 255 cabe en 8 bits y -1 no', () => {
    expect(reduce(start(10, 8, false), { type: 'enter', value: 255n }).value).toBe(255n);
    expect(reduce(start(16, 8), { type: 'enter', value: 255n }).value).toBe(255n);
    expect(reduce(start(10, 8, false), { type: 'enter', value: -1n }).notice).toBe('BYTE sin signo: de 0 a 255');
  });
});
