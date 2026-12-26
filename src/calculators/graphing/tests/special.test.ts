import { describe, expect, it } from 'vitest';
import { compile } from '../formula';
import { contour } from '../contour';
import { specialPoints } from '../special';
import { toWorld, type Window } from '../window';

const size = { width: 400, height: 300 };
const view: Window = { x: 0, y: 0, ux: 0.05, uy: 0.05 };
const f = (text: string) => compile(text).formula;
const find = (text: string, kind: string, others: string[] = []) =>
  specialPoints(f(text), others.map(f), view, size).filter((point) => point.kind === kind).map(({ x, y }) => [x, y]);
const near = (...points: number[][]) => points.map((point) => point.map((n) => expect.closeTo(n, 6)));

describe('puntos notables', () => {
  it('raíces', () => {
    expect(find('x^2-2', 'root')).toEqual(near([-Math.SQRT2, 0], [Math.SQRT2, 0]));
    expect(find('x^3-x', 'root')).toEqual(near([-1, 0], [0, 0], [1, 0]));
    expect(find('(x-1.23)^2', 'root')).toEqual(near([1.23, 0])); // toca el eje sin cruzarlo
  });
  it('una asíntota o un escalón no son raíces ni extremos', () => {
    for (const text of ['1/x', 'tan(x+1.5707963)', 'floor(x)+0.5']) {
      const all = specialPoints(f(text), [], view, size).filter(({ kind }) => kind !== 'intercept' && kind !== 'root');
      expect(all, text).toEqual([]);
    }
    expect(find('1/x', 'root')).toEqual([]);
    expect(find('floor(x)+0.5', 'root')).toEqual([]);
  });
  it('máximos, mínimos y corte con el eje Y', () => {
    expect(find('x^3-3x', 'maximum')).toEqual(near([-1, 2]));
    expect(find('x^3-3x', 'minimum')).toEqual(near([1, -2]));
    expect(find('cos(x)', 'intercept')).toEqual(near([0, 1]));
    expect(find('1/x', 'intercept')).toEqual([]);
  });
  it('una constante no tiene extremos aunque el redondeo haga ruido', () => {
    expect(specialPoints(f('sin(x)^2+cos(x)^2'), [], view, size).map(({ kind }) => kind)).toEqual(['intercept']);
  });
  it('cortes entre curvas; dos iguales no se cortan en puntos', () => {
    expect(find('x^2', 'intersection', ['x+2'])).toEqual(near([-1, 1], [2, 4]));
    expect(find('x^2', 'intersection', ['x*x'])).toEqual([]);
  });
  it('si hay demasiados no se marcan: taparían la curva', () => {
    expect(find('sin(200x)', 'root')).toEqual([]);
  });
});

describe('ecuaciones', () => {
  const points = (left: string, right = '0', window = view) => {
    const line = contour((x, y) => f(left)(x, y) - f(right)(x, y), window, size);
    const all: { x: number; y: number }[] = [];
    for (let i = 0; i < line.length; i += 2) if (Number.isFinite(line[i]!)) all.push(toWorld(window, size, line[i]!, line[i + 1]!));
    return all;
  };
  it('una circunferencia: todos sus puntos y en todas direcciones', () => {
    const circle = points('x^2+y^2', '9');
    for (const { x, y } of circle) expect(Math.hypot(x, y)).toBeCloseTo(3, 4);
    const octants = new Set(circle.map(({ x, y }) => Math.floor((Math.atan2(y, x) + Math.PI) / (Math.PI / 8))));
    expect(octants.size).toBeGreaterThanOrEqual(16);
  });
  it('rectas verticales, también justo sobre la cuadrícula', () => {
    for (const x of ['3', '0', '-1.234']) {
      const line = points('x', x);
      expect(line.length).toBeGreaterThan(20);
      for (const point of line) expect(point.x).toBeCloseTo(Number(x), 4);
    }
  });
  it('las dos ramas de una hipérbola, sin inventar la asíntota', () => {
    for (const { x, y } of points('y', '1/x')) expect(x * y).toBeCloseTo(1, 2);
    expect(new Set(points('x*y', '1').map(({ x }) => Math.sign(x)))).toEqual(new Set([-1, 1]));
  });
  it('sin solución no dibuja nada', () => expect(points('x^2+y^2', '-1')).toEqual([]));
});
