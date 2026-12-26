import { describe, expect, it } from 'vitest';
import { initialState, reduce } from '../engine';
import { axisTicks, defaults, piLabel, readNumber, readUnit, settingsCodec } from '../settings';
import { initialWindow, rangeOf, toPixel, withRange, zoom } from '../window';

const size = { width: 400, height: 300 };

describe('rango de los ejes', () => {
  it('cada eje va por su lado y llega justo de borde a borde', () => {
    const window = withRange(withRange(initialWindow, size, 'x', 0, 100)!, size, 'y', -1, 1)!;
    expect(rangeOf(window, size, 'x')).toEqual({ min: 0, max: 100 });
    expect(rangeOf(window, size, 'y')).toEqual({ min: -1, max: 1 });
    expect(toPixel(window, size, 0, 1)).toEqual({ x: 0, y: 0 });
    expect(toPixel(window, size, 100, -1)).toEqual({ x: 400, y: 300 });
  });
  it('acercar conserva la proporción entre los ejes', () => {
    const window = withRange(initialWindow, size, 'x', 0, 1000)!;
    let near = window;
    for (let i = 0; i < 100; i++) near = zoom(near, size, 10, 10, 3);
    expect(near.ux / near.uy).toBeCloseTo(window.ux / window.uy, 6);
  });
  it.each([[5, 5], [5, -5], [0, 1e-12], [0, 1e300], [1e11, 1e11 + 1e-6], [NaN, 1]])('no acepta de %s a %s', (min, max) => {
    expect(withRange(initialWindow, size, 'x', min, max)).toBeNull();
  });
});

describe('unidad de los ejes', () => {
  it('se escribe como cualquier número', () => {
    expect(['', 'π', 'pi/2', '100', '2,5'].map(readUnit)).toEqual([1, Math.PI, Math.PI / 2, 100, 2.5]);
    expect(['0', '-1', 'x', '2+', 'foo', '1/0', '10^9'].map(readUnit)).toEqual(Array(7).fill(null));
    expect(readNumber('-2π')).toBeCloseTo(-6.283185, 6);
    expect(readNumber('1/0')).toBeNull();
  });
  it('las marcas son múltiplos de ella, con su nombre', () => {
    const { values } = axisTicks(-7, 7, 14 / 400, Math.PI);
    expect(values.map((value) => (value === 0 ? '0' : piLabel(value)))).toEqual(['−2π', '−π', '0', 'π', '2π']);
    expect(axisTicks(0, 1000, 2.5, 250).values).toEqual([0, 250, 500, 750, 1000]);
  });
  it.each([[Math.PI / 2, 'π/2'], [-1.5 * Math.PI, '−3π/2'], [10 * Math.PI, '10π'], [Math.PI / 5, 'π/5'], [3, null], [0, null]])('%s → %s', (value, text) => {
    expect(piLabel(value)).toBe(text);
  });
});

describe('ajustes', () => {
  it('cambian uno a uno y se pueden recuperar los iniciales sin tocar lo demás', () => {
    let state = reduce(initialState, { type: 'edit', index: 0, text: 'x' });
    state = reduce(reduce(state, { type: 'switch', name: 'points' }), { type: 'thickness', value: 99 });
    state = reduce(state, { type: 'name', name: 'nameX', text: 'tiempo (s)' });
    expect(state.settings).toEqual({ ...defaults, points: false, thickness: 8, nameX: 'tiempo (s)' });
    state = reduce(state, { type: 'defaults' });
    expect(state.settings).toBe(defaults);
    expect(state.slots[0]!.text).toBe('x');
  });
  it('de unos guardados a medias se conserva lo sano', () => {
    expect(settingsCodec.decode({ grid: false, thickness: 'x', nameX: 'x'.repeat(99), nameY: 'm', otro: 1 })).toEqual({ ...defaults, grid: false, nameY: 'm' });
    expect(settingsCodec.decode(null)).toBeUndefined();
  });
});
