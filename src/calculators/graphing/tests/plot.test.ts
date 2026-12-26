import { describe, expect, it } from 'vitest';
import { compile } from '../formula';
import { sample } from '../plot';
import { initialWindow, pan, ticks, toPixel, toWorld, zoom, type Window } from '../window';

const size = { width: 400, height: 300 };
const view: Window = { x: 0, y: 0, ux: 0.05, uy: 0.05 }; // 20 px por unidad: de −10 a 10

/** Trazos continuos, en unidades de la gráfica. */
function strokes(text: string, window = view): { x: number; y: number }[][] {
  const points = sample(compile(text).formula, window, size);
  const all: { x: number; y: number }[][] = [[]];
  for (let i = 0; i < points.length; i += 2) {
    if (!Number.isFinite(points[i + 1]!)) all.push([]);
    else all.at(-1)!.push(toWorld(window, size, points[i]!, points[i + 1]!));
  }
  return all.filter((stroke) => stroke.length > 1);
}

describe('muestrear', () => {
  it('los puntos están sobre la curva, de lado a lado', () => {
    const [line, ...rest] = strokes('sin(x)');
    expect(rest).toEqual([]);
    expect(line![0]!.x).toBeCloseTo(-10, 4);
    expect(line!.at(-1)!.x).toBeCloseTo(10, 4);
    for (const { x, y } of line!) expect(y).toBeCloseTo(Math.sin(x), 4);
  });
  it('no une los lados de una asíntota', () => {
    const [left, right, ...rest] = strokes('1/x');
    expect(rest).toEqual([]);
    expect(left!.at(-1)!.x).toBeLessThanOrEqual(0);
    expect(right![0]!.x).toBeGreaterThanOrEqual(0);
    expect(left!.at(-1)!.y).toBeLessThan(-7); // llega hasta el borde
    expect(right![0]!.y).toBeGreaterThan(7);
  });
  it('tan(x) tiene una rama por periodo', () => {
    expect(strokes('tan(x)')).toHaveLength(7); // asíntotas en ±π/2, ±3π/2 y ±5π/2
  });
  it('los escalones no se unen, pero una pendiente muy fuerte sí', () => {
    expect(strokes('floor(x)', { x: 0.5, y: 0, ux: 0.01, uy: 0.01 })).toHaveLength(5);
    expect(strokes('atan(1000x)')).toHaveLength(1);
    expect(strokes('1000x')).toHaveLength(1);
  });
  it('llega hasta el borde del dominio', () => {
    const [root] = strokes('sqrt(x-0.123)');
    expect(root![0]!.x).toBeCloseTo(0.123, 3);
    expect(root![0]!.y).toBeCloseTo(0, 2);
    const [log] = strokes('ln(x)');
    expect(log![0]!.y).toBeLessThan(-7);
  });
  it('un punto suelto sin valor no abre un hueco visible', () => {
    const parts = strokes('sin(x)/x');
    const gap = parts.length === 1 ? 0 : parts[1]![0]!.x - parts[0]!.at(-1)!.x;
    expect(gap).toBeLessThan(view.ux);
  });
  it('sin valores no dibuja nada, y todo cabe en lo que la tarjeta gráfica maneja', () => {
    expect(strokes('sqrt(-1-x^2)')).toEqual([]);
    for (const value of sample(compile('exp(exp(x))').formula, view, size)) if (Number.isFinite(value)) expect(Math.abs(value)).toBeLessThan(2000);
  });
});

describe('ventana', () => {
  it('acercar deja quieto el punto señalado', () => {
    const before = toWorld(view, size, 310, 40);
    const near = zoom(view, size, 310, 40, 3);
    expect(near.ux).toBeCloseTo(view.ux / 3, 12);
    const after = toWorld(near, size, 310, 40);
    expect(after.x).toBeCloseTo(before.x, 10);
    expect(after.y).toBeCloseTo(before.y, 10);
  });
  it('arrastrar mueve la gráfica con el dedo', () => {
    const point = toWorld(view, size, 100, 100);
    const { x, y } = toPixel(pan(view, 30, -20), size, point.x, point.y);
    expect([x, y]).toEqual([expect.closeTo(130, 8), expect.closeTo(80, 8)]);
  });
  it('no se puede acercar o alejar hasta que los números fallen', () => {
    let near = view, far = view;
    for (let i = 0; i < 200; i++) {
      near = zoom(near, size, 13, 200, 4);
      far = zoom(far, size, 13, 200, 0.25);
    }
    for (const window of [near, far]) {
      const marks = ticks(window.x - 200 * window.ux, window.x + 200 * window.ux, window.ux);
      expect(marks.values.length).toBeGreaterThan(1);
      expect(new Set(marks.values.map((v) => toPixel(window, size, v, 0).x)).size).toBe(marks.values.length);
    }
  });
  it.each([[0.05, 5, [-10, -5, 0, 5, 10]], [0.02, 2, [-4, -2, 0, 2, 4]], [0.001, 0.1, [-0.2, -0.1, 0, 0.1, 0.2]]])('con %s por píxel las marcas van de %s en %s', (unit, step, values) => {
    const marks = ticks(-200 * unit, 200 * unit, unit);
    expect(marks.step).toBeCloseTo(step, 12);
    expect(marks.values).toEqual(values);
  });
  it('empieza centrada', () => {
    expect(toPixel(initialWindow, size, 0, 0)).toEqual({ x: 200, y: 150 });
  });
});
