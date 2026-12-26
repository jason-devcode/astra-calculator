import { describe, expect, it } from 'vitest';
import { strokeTriangles } from './stroke';

function area(t: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < t.length; i += 6) {
    sum += Math.abs((t[i + 2]! - t[i]!) * (t[i + 5]! - t[i + 1]!) - (t[i + 4]! - t[i]!) * (t[i + 3]! - t[i + 1]!)) / 2;
  }
  return sum;
}

describe('strokeTriangles', () => {
  it('un segmento cubre largo × grosor', () => {
    expect(area(strokeTriangles(new Float32Array([0, 0, 30, 40]), 4))).toBeCloseTo(200, 3);
  });
  it('un punto no finito corta el trazo sin unir los extremos', () => {
    const cut = new Float32Array([0, 0, 10, 0, NaN, NaN, 20, 0, 30, 0]);
    expect(area(strokeTriangles(cut, 2))).toBeCloseTo(40, 3);
  });
  it('tolera puntos repetidos y listas degeneradas', () => {
    expect(strokeTriangles(new Float32Array([5, 5, 5, 5]), 2)).toHaveLength(0);
    expect(strokeTriangles(new Float32Array([1, 1]), 2)).toHaveLength(0);
    expect(strokeTriangles(new Float32Array(), 2)).toHaveLength(0);
  });
});
