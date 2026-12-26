import { describe, expect, it } from 'vitest';
import { analyse, dependentsOf, type Item } from '../document';

const items = (...texts: string[]): Item[] => analyse(texts.map((text) => ({ text, visible: true })));
const value = (item: Item | undefined, x: number) => (item?.kind === 'function' ? item.formula(x, 0) : undefined);

describe('qué es cada fila', () => {
  it.each([
    ['x^2', 'function'], ['y = 2x', 'function'], ['f(x) = sin x', 'function'], ['3', 'function'], ['a = 2', 'value'], ['a = 2pi', 'value'],
    ['(1, 2)', 'point'], ['A = (1.5, -2)', 'point'], ['x^2 + y^2 = 9', 'equation'], ['x = 3', 'equation'], ['y^2 = x', 'equation'], ['2y = x', 'equation'], ['  ', 'empty'],
  ])('%s es %s', (text, kind) => expect(items(text)[0]!.kind).toBe(kind));

  it('las coordenadas se separan con coma; en lo demás la coma es decimal', () => {
    expect(items('(1,2)')[0]).toMatchObject({ x: 1, y: 2 });
    expect(items('(1.5, 2^3)')[0]).toMatchObject({ x: 1.5, y: 8 });
    expect(value(items('(1,5)x')[0], 2)).toBe(3);
  });
  it('la y de una función va sola a la izquierda', () => {
    expect(items('y = x + y')[0]!.kind).toBe('equation');
    expect(items('x + y')[0]).toMatchObject({ kind: 'error', code: 'noEquals' });
  });
});

describe('unas filas usan otras, en cualquier orden', () => {
  it('funciones, con nombre propio o el que les toca', () => {
    const list = items('x^2', 'g(x) = f(x) + a', 'a = 3', 'h(2x)', 'h(x) = x + 1');
    expect(value(list[1], 2)).toBe(7);
    expect(list[0]).toMatchObject({ name: 'f' });
    expect(value(list[3], 2)).toBe(5);
  });
  it('números que dependen de otros; solo los escritos a mano son deslizadores', () => {
    const list = items('b = 2a', 'a = 3', '(a, b)');
    expect(list[0]).toMatchObject({ kind: 'value', value: 6, slider: false });
    expect(list[1]).toMatchObject({ kind: 'value', value: 3, slider: true });
    expect(list[2]).toMatchObject({ kind: 'point', x: 3, y: 6, free: false });
    expect(items('a = -2.5')[0]).toMatchObject({ value: -2.5, slider: true });
    expect(items('(1, -2)')[0]).toMatchObject({ free: true });
  });
  it.each([
    [['f(x) = f(x) + 1'], 0, 'cycle', 'f'], [['a = b', 'b = a'], 0, 'cycle', 'a'], [['a = 1', 'a = 2'], 1, 'repeated', 'a'],
    [['a x'], 0, 'unknown', 'a'], [['a = x'], 0, 'unexpected', 'x'], [['f(x) = y'], 0, 'unexpected', 'y'], [['x = 1 = 2'], 0, 'unexpected', '='], [['(1, x)'], 0, 'unexpected', 'x'], [['a ='], 0, 'incomplete', ''],
  ])('%j', (texts, index, code, name) => {
    expect(items(...texts)[index]).toMatchObject({ kind: 'error', code, name });
  });
  it('un error en una fila no estropea las demás', () => {
    const list = items('a x', '2+', 'x');
    expect(value(list[2], 5)).toBe(5);
    expect(items('g(x) = b x', 'g(x) + 1')[1]).toMatchObject({ kind: 'error', code: 'broken', name: 'g' });
  });
  it('un hueco vacío no define nada', () => {
    expect(analyse([null, { text: 'x', visible: false }])).toMatchObject([{ kind: 'empty' }, { kind: 'function', name: 'g' }]);
  });
});

describe('qué depende de una fila', () => {
  const lost = (index: number, ...texts: string[]) => dependentsOf(texts.map((text) => ({ text, visible: true })), index);
  it('lo que la usa y, a su vez, lo que usa a eso', () => {
    const rows = ['a = 2', 'a x^2', 'g(x) = f(x+1)', 'b = 2a', '(b, 1)', 'x + 1', 'x^2 + y^2 = a'];
    // La fila 1 no tiene nombre: es g por su sitio, pero la 2 ya se llama g. Así que nadie la usa.
    expect(lost(0, ...rows)).toEqual([1, 3, 4, 6]);
    expect(lost(3, ...rows)).toEqual([4]);
    expect(lost(5, ...rows)).toEqual([]);
  });
  it('por el nombre automático también', () => expect(lost(0, 'x^2', 'f(x) + 1', '2g(x)')).toEqual([1, 2]));
  it('una letra dentro de una función no es un uso', () => expect(lost(0, 's = 1', 'sin(x)', 'asin(x) + abs(x)')).toEqual([]));
  it('una fila con otro error también cuenta', () => expect(lost(0, 'a = 1', 'z a', 'a +')).toEqual([1, 2]));
  it('un ciclo no lo deja colgado', () => expect(lost(0, 'a = b', 'b = a')).toEqual([1]));
});
