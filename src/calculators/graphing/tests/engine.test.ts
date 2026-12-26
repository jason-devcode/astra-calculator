import { describe, expect, it } from 'vitest';
import { translate } from '@/core/translate';
import { codecs } from '../codecs';
import { initialState, reduce, SLOTS, type Action, type State } from '../engine';
import es from '../i18n/es';
import { describeSpecial, formatNumber, nearest, present, sliderRange, tracePoint, withPoint, withValue } from '../view-model';
import { initialWindow } from '../window';

const i18n = { lang: 'es' as const, t: (key: string, params?: Record<string, string | number>) => translate({ ...es, point: ',' }, key, params) };
const play = (...actions: Action[]): State => actions.reduce(reduce, initialState);
const edit = (index: number, text: string): Action => ({ type: 'edit', index, text });

describe('funciones', () => {
  it('se añaden hasta el máximo y al quitar una las demás conservan su color', () => {
    let state = play(edit(0, 'x'), { type: 'add' }, edit(1, 'x^2'), { type: 'add' }, edit(2, 'x^3'));
    state = reduce(state, { type: 'remove', index: 1 });
    expect(state.slots.map((slot) => slot?.text)).toEqual(['x', undefined, 'x^3', ...Array(SLOTS - 3).fill(undefined)]);
    state = reduce(state, { type: 'add' });
    expect(state.slots[1]).toEqual({ text: '', visible: true });
    expect(reduce(state, { type: 'add' }).slots.filter(Boolean)).toHaveLength(3); // ya hay una por escribir
    for (let i = 0; i < SLOTS; i++) state = reduce(reduce(state, { type: 'add' }), edit(state.slots.findIndex((slot) => !slot?.text), 'x'));
    expect(state.slots.filter(Boolean)).toHaveLength(SLOTS);
    expect(present(state, i18n)['canAdd']).toBe(false);
  });
  it('siempre queda un campo donde escribir', () => {
    expect(play(edit(0, 'x'), { type: 'remove', index: 0 })).toEqual(initialState);
  });
  it('cada error se explica junto a su función', () => {
    const view = present(play(edit(0, '2+'), edit(1, 'zoo'), edit(2, 'x)'), edit(3, '')), i18n);
    expect([view['error0'], view['error1'], view['error2'], view['error3']]).toEqual(['Falta algo por escribir', '«zoo» no está definido', '«)» no puede ir ahí', '']);
  });
});

describe('deslizadores y puntos', () => {
  it('ofrece crear el número que falta, y entonces la función vale', () => {
    const state = play(edit(0, 'a x'));
    expect(present(state, i18n)).toMatchObject({ missing0: true, create0: 'Crear a' });
    expect(present(reduce(state, { type: 'create', name: 'a' }), i18n)).toMatchObject({ valid0: true, text1: 'a = 1', slider1: true, value1: 1 });
  });
  it('al borrar algo que otras filas usan, estas lo dicen y se recuperan cuando vuelve', () => {
    const state = play(edit(0, 'a x'), edit(1, 'a = 2'), edit(2, 'f(x) + 1'));
    const without = reduce(state, { type: 'remove', index: 1 });
    expect(present(without, i18n)).toMatchObject({ error0: '«a» no está definido', create0: 'Crear a', error2: 'Hay un error en «f»', missing2: false });
    expect(present(reduce(without, { type: 'create', name: 'a' }), i18n)).toMatchObject({ valid0: true, valid2: true });
  });
  it('a una función borrada no se le ofrece un número', () => {
    const state = reduce(play(edit(0, 'x'), edit(1, 'f(x) + 1'), edit(2, 'c(x+1)')), { type: 'remove', index: 0 });
    expect(present(state, i18n)).toMatchObject({ error1: '«f» no está definido', missing1: false, missing2: true });
  });
  it('moverlos reescribe la fila', () => {
    expect(withValue('a=1', 0.1 + 0.2)).toBe('a = 0.3');
    expect(withValue('k = 2', 1e-7)).toBe('k = 0.000000100000'); // «1e-7» se leería como 1 · e − 7
    expect(withPoint('A = (1, 2)', -1.256, 3, { ux: 0.1, uy: 0.1 })).toBe('A = (-1.3, 3)');
    expect(withPoint('(1, 2)', 0.123, 0.5, { ux: 1, uy: 0.01 })).toBe('(0, 0.5)');
  });
  it('el recorrido abarca el valor', () => {
    expect([0, -5, 7, 100, 101].map((value) => sliderRange(value).bound)).toEqual([5, 5, 10, 100, 1000]);
  });
});

describe('leer valores sobre la curva', () => {
  const state = play(edit(0, 'x^2'), edit(1, '-1'), edit(2, 'ln(x)'));
  it('elige la más cercana, salta las ocultas o sin valor y no llega a las lejanas', () => {
    expect(nearest(state, -1, 0.8, 99)).toBe(0);
    expect(nearest(state, -1, -0.5, 99)).toBe(1);
    expect(nearest(reduce(state, { type: 'toggle', index: 0 }), -1, 0.8, 99)).toBe(1);
    expect(nearest(play(edit(0, 'ln(x)')), -1, 0, 99)).toBeNull();
    expect(nearest(state, -1, 8, 24)).toBeNull();
    // Muy inclinada: queda a un píxel de lado aunque en vertical esté lejos.
    expect(nearest(play(edit(0, '100x')), 0.05, 0, 24)).toBe(0);
  });
  it('la y que se lee es la de la x que se lee', () => {
    const point = tracePoint(state, 0, 1.23456, i18n)!;
    expect(point).toMatchObject({ x: 1.23, y: 1.23 ** 2, text: 'x = 1,23   y = 1,5129' });
  });
  it('un punto notable dice qué es, sin restos de la aproximación', () => {
    expect(describeSpecial(state, { kind: 'root', x: 1.0000000001, y: 0 }, i18n)).toBe('Raíz: x = 1   y = 0');
    expect(describeSpecial(state, { kind: 'intersection', x: Math.SQRT2, y: 2, other: 1 }, i18n)).toBe('Corte con g: x = 1,414214   y = 2');
  });
});

it.each([[0, 'cero'], [-2.5, '−2,5'], [1e-9, '1e−9'], [2e8, '2e8'], [1 / 3, '0,33333333'], [123456, '123456'], [0.1 + 0.2, '0,3']])('escribe %s', (value, text) => {
  expect(formatNumber(value, ',')).toBe(text === 'cero' ? '0' : text);
});

describe('guardar', () => {
  const through = (key: 'slots' | 'window', value: any) => codecs[key]!.decode(JSON.parse(JSON.stringify((codecs[key] as any).encode(value))));
  it('vuelve lo escrito, aunque esté a medias', () => {
    const state = play(edit(0, 'sin('), { type: 'add' }, edit(1, 'x'), { type: 'toggle', index: 1 }, { type: 'remove', index: 0 });
    expect(through('slots', state.slots)).toEqual(state.slots);
    expect(through('window', { x: 3, y: -4, ux: 0.1, uy: 0.1 })).toEqual({ x: 3, y: -4, ux: 0.1, uy: 0.1 });
  });
  it.each([[null], [7], [[]], [Array(12).fill(null)], [Array(12).fill({ text: 5 })], [Array(12).fill({ text: 'x'.repeat(999), visible: true })]])('descarta %j', (raw) => {
    expect(codecs.slots!.decode(raw)).toBeUndefined();
  });
  it.each([null, {}, { x: 0, y: 0, ux: 0, uy: 0 }, { x: 0, y: 0, ux: -1, uy: -1 }, { x: 'a', y: 0, ux: 1, uy: 1 }, { x: 1e300, y: 0, ux: 1, uy: 1 }])('descarta la ventana %j', (raw) => {
    expect(codecs.window!.decode(raw)).toBeUndefined();
  });
  it('empieza en el centro', () => expect(initialState.window).toBe(initialWindow));
});
