import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { frameOf, type Stroke } from '../ink';
import { pressed, touched } from '../pen';
import { outlineOf } from '../sketch';
import { tidy } from '../tidy';

/** Un camino con el temblor de una mano: `shake` píxeles a cada lado. */
const shaky = (path: (t: number) => [number, number], shake = 1.5, count = 60): Stroke =>
  Array.from({ length: count }, (_, i) => { const [x, y] = path(i / (count - 1)); return [x + Math.sin(i * 1.7) * shake, y + Math.cos(i * 2.3) * shake]; }).flat();
const pairs = (stroke: Stroke): [number, number][] => Array.from({ length: stroke.length / 2 }, (_, i) => [stroke[i * 2]!, stroke[i * 2 + 1]!]);

describe('el grosor', () => {
  it('despacio se aprieta más que deprisa, y nunca se sale de 0 a 1', () => {
    const after = (distance: number): number => Array.from({ length: 30 }).reduce<number>((force) => pressed(force, distance), 0.5);
    expect(after(2)).toBeGreaterThan(after(6));
    expect(after(6)).toBeGreaterThan(after(20));
    expect([after(0), after(1000)].every((force) => force >= 0 && force <= 1)).toBe(true);
  });
  it('un trazo mide lo que el lápiz a presión media, y más donde se aprieta', () => {
    const line = [0, 50, 40, 50, 80, 50, 120, 50, 160, 50], tall = (force: number[]): number => { const { top, bottom } = frameOf([outlineOf(line, { size: 10, force }, true)]); return bottom - top; };
    expect(tall([0.5, 0.5, 0.5, 0.5, 0.5])).toBeCloseTo(10, 0);
    expect(tall([1, 1, 1, 1, 1])).toBeGreaterThan(tall([0.2, 0.2, 0.2, 0.2, 0.2]) * 1.5);
  });
});

describe('la goma', () => {
  it('toca lo que pasa por debajo, no lo que está cerca', () => {
    const strokes = [[0, 0, 100, 0], [0, 30, 100, 30], [50, 12]];
    expect(touched(strokes, 50, 6, 8)).toEqual([0, 2]);
    expect(touched(strokes, 130, 0, 8)).toEqual([]);
  });
});

describe('el trazo inteligente', () => {
  it('una recta temblorosa y casi horizontal queda recta y horizontal, sin moverse', () => {
    const points = pairs(tidy(shaky((t) => [20 + t * 200, 50 + t * 10])).stroke);
    expect(Math.max(...points.map(([, y]) => Math.abs(y - 55)))).toBeLessThan(1.5);
    expect(new Set(points.map(([, y]) => y.toFixed(6))).size).toBe(1);
    expect(Math.abs(points.at(-1)![0] - points[0]![0] - 200)).toBeLessThan(4);
  });
  it('una inclinada queda recta y sigue inclinada', () => {
    const points = pairs(tidy(shaky((t) => [t * 100, t * 100])).stroke);
    expect(Math.max(...points.map(([x, y]) => Math.abs(x - y)))).toBeLessThan(4);
    expect(points.at(-1)![1]).toBeGreaterThan(95);
  });
  it('un círculo a pulso queda redondo y cerrado, aunque no se junten las puntas', () => {
    const points = pairs(tidy(shaky((t) => [100 + 42 * Math.cos(t * 6), 100 + 39 * Math.sin(t * 6)])).stroke), radii = points.map(([x, y]) => Math.hypot(x - 100, y - 100));
    expect(Math.max(...radii) - Math.min(...radii)).toBeLessThan(3);
    expect(Math.hypot(points[0]![0] - points.at(-1)![0], points[0]![1] - points.at(-1)![1])).toBeLessThan(0.01);
  });
  it('un óvalo como el de un 0 sigue siendo un óvalo', () => {
    const { left, right, top, bottom } = frameOf([tidy(shaky((t) => [100 + 20 * Math.cos(t * 6.2), 100 + 40 * Math.sin(t * 6.2)], 1)).stroke]);
    expect((bottom - top) / (right - left)).toBeGreaterThan(1.7);
  });
  it('un 7 conserva su esquina y sus dos rectas', () => {
    const points = pairs(tidy(shaky((t) => (t < 0.4 ? [t * 150, 0] : [60 - (t - 0.4) * 60, (t - 0.4) * 150]))).stroke);
    expect(Math.min(...points.map(([x, y]) => Math.hypot(x - 60, y)))).toBeLessThan(5);
  });
  it('un punto y una coma no se tocan', () => expect([tidy([5, 5]).stroke, tidy([5, 5, 6, 9, 4, 12]).stroke]).toEqual([[5, 5], [5, 5, 6, 9, 4, 12]]));
  it('sea cual sea el garabato, no se va de su sitio y la presión sigue a cada punto', () => fc.assert(fc.property(
    fc.array(fc.tuple(fc.integer({ min: 0, max: 300 }), fc.integer({ min: 0, max: 300 })), { minLength: 1, maxLength: 80 }), (raw) => {
      const stroke = raw.flat(), { stroke: neat, force } = tidy(stroke, raw.map(() => 0.5)), before = frameOf([stroke]), after = frameOf([neat]);
      const size = Math.max(before.right - before.left, before.bottom - before.top);
      expect(neat.every(Number.isFinite)).toBe(true);
      expect(force).toHaveLength(neat.length / 2);
      expect(Math.max(before.left - after.left, after.right - before.right, before.top - after.top, after.bottom - before.bottom)).toBeLessThanOrEqual(size * 0.25 + 1);
    },
  )));
});
