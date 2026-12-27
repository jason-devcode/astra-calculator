import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { crosses, frameOf, scratched, simplify, type Stroke } from '../ink';

const line: Stroke = [0, 50, 100, 50];
/** Un zigzag de lado a lado, como al tachar. */
const zigzag = (left: number, right: number, top: number, step: number, times: number): number[] =>
  Array.from({ length: times }, (_, i) => [i % 2 ? right : left, top + i * step]).flat();

describe('un trazo', () => {
  it('su caja', () => expect(frameOf([[3, 8, 1, 9], [5, 2]])).toEqual({ left: 1, top: 2, right: 5, bottom: 9 }));
  it('una recta con puntos de más se queda en sus extremos', () => expect(simplify([0, 0, 1, 1, 2, 2, 9, 9], 0.1)).toEqual([0, 0, 9, 9]));
  it('una esquina se conserva', () => expect(simplify([0, 0, 5, 0, 10, 0, 10, 5, 10, 10], 0.1)).toEqual([0, 0, 10, 0, 10, 10]));
  it('simplificar nunca añade puntos ni mueve los extremos', () => fc.assert(fc.property(
    fc.array(fc.tuple(fc.integer({ min: 0, max: 500 }), fc.integer({ min: 0, max: 500 })), { minLength: 1, maxLength: 60 }), fc.double({ min: 0.1, max: 20, noNaN: true }),
    (points, tolerance) => {
      const stroke = points.flat();
      const short = simplify(stroke, tolerance);
      expect(short.length).toBeLessThanOrEqual(stroke.length);
      expect([short.slice(0, 2), short.slice(-2)]).toEqual([stroke.slice(0, 2), stroke.slice(-2)]);
    },
  )));
  it('dos rectas en cruz se cortan; dos paralelas, no', () => {
    expect(crosses(line, [50, 0, 50, 100])).toBe(true);
    expect(crosses(line, [0, 60, 100, 60])).toBe(false);
  });
});

describe('tachar', () => {
  const word: Stroke[] = [[20, 10, 20, 40], [60, 10, 60, 40], [300, 10, 300, 40]];
  it('un zigzag borra lo que cubre y nada más', () => expect(scratched(zigzag(0, 90, 8, 5, 8), word)).toEqual([0, 1]));
  it('sobre el papel vacío no borra', () => expect(scratched(zigzag(400, 490, 8, 5, 8), word)).toBeNull());
  it('una raya que cruza no es un tachón: podría ser un +', () => expect(scratched([0, 25, 90, 25], word)).toBeNull());
  it('una w escrita encima tampoco', () => expect(scratched([5, 5, 25, 45, 40, 5, 60, 45, 80, 5], word)).toBeNull());
});
