import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { frameOf, type Stroke } from '../ink';
import { placed, strokesOf } from '../photo';
import { shot, type Mark } from './paper';

const frame = (strokes: readonly Stroke[]): number[] => Object.values(frameOf(strokes));
/** Cada lado, a menos de unos píxeles de donde se dibujó. */
const near = (strokes: readonly Stroke[], sides: number[], within = 5): void => frame(strokes).forEach((side, i) => expect(Math.abs(side - sides[i]!), `lado ${i}`).toBeLessThanOrEqual(within));

const bar: Mark = [150, 200, 450, 200];
const plus: Mark[] = [[200, 200, 400, 200], [300, 100, 300, 300]];

describe('de la tinta a los trazos', () => {
  it('una raya gruesa es un solo trazo por su centro', () => {
    const strokes = strokesOf(shot({ marks: [bar] }));
    expect(strokes).toHaveLength(1);
    near(strokes, [150, 200, 450, 200]);
  });
  it('un + conserva sus cuatro puntas, sin pelos de más', () => {
    const strokes = strokesOf(shot({ marks: plus }));
    near(strokes, [200, 100, 400, 300]);
    expect(strokes.length).toBeLessThanOrEqual(5);
  });
  it('un cuadrado sigue cerrado', () => {
    const strokes = strokesOf(shot({ marks: [[200, 100, 400, 100], [400, 100, 400, 300], [400, 300, 200, 300], [200, 300, 200, 100]] }));
    near(strokes, [200, 100, 400, 300]);
    const [first, last] = [strokes[0]!.slice(0, 2), strokes.at(-1)!.slice(-2)];
    expect(Math.hypot(first[0]! - last[0]!, first[1]! - last[1]!)).toBeLessThan(3);
  });
  it('un punto se conserva', () => expect(strokesOf(shot({ marks: [bar, [300, 260, 300, 260]] }))).toHaveLength(2));
});

describe('lo que no es tinta', () => {
  it('papel vacío, aunque la luz cambie: nada', () => {
    expect(strokesOf(shot({ marks: [] }))).toEqual([]);
    expect(strokesOf(shot({ marks: [], light: (x) => 0.4 + x * 0.6 }))).toEqual([]);
  });
  it('ni una sombra ni una cuadrícula cambian lo leído', () => {
    near(strokesOf(shot({ marks: plus, light: (x, y) => (x + y > 0.9 ? 0.55 : 1) })), [200, 100, 400, 300]);
    near(strokesOf(shot({ marks: plus, grid: 40 })), [200, 100, 400, 300]);
  });
  it('la mesa que asoma detrás del papel no cuenta', () => near(strokesOf(shot({ marks: plus, light: (x) => (x < 0.12 ? 0.25 : 1) })), [200, 100, 400, 300]));
  it('una mancha tampoco', () => near(strokesOf(shot({ marks: [...plus, [500, 60, 501, 60, 30]] })), [200, 100, 400, 300]));
  it('la letra clara, donde la foto está desenfocada, tampoco se pierde', () => {
    // Cinco rayas cada vez más tenues: la última oscurece algo más de la mitad que la primera.
    const marks = [0.75, 0.68, 0.6, 0.52, 0.45].map((tone, i): Mark => [60 + i * 60, 150, 60 + i * 60, 250, 3, tone]);
    expect(strokesOf(shot({ marks }))).toHaveLength(5);
  });
  it('la tiza en una pizarra se lee igual', () => near(strokesOf(shot({ marks: plus, chalk: true })), [200, 100, 400, 300]));
});

it('en la hoja queda centrada y sin deformar ni perder detalle', () => fc.assert(fc.property(
  fc.array(fc.array(fc.integer({ min: 0, max: 1600 }), { minLength: 4, maxLength: 4 }), { minLength: 1, maxLength: 5 }), fc.integer({ min: 200, max: 1200 }), fc.integer({ min: 200, max: 900 }),
  (strokes, width, height) => {
    const [left, top, right, bottom] = frame(placed(strokes, width, height)) as [number, number, number, number], [l, t, r, b] = frame(strokes) as [number, number, number, number];
    expect(Math.min(left, top)).toBeGreaterThan(23.9);
    expect((left + right) / (top + bottom)).toBeCloseTo(width / height, 3);
    expect((right - left) * (b - t)).toBeCloseTo((bottom - top) * (r - l), 1);
    expect(right - left).toBeGreaterThanOrEqual(r - l - 1e-6);
  },
)));
