import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { changeFigure, detailsOf, drawn, plainFigure, readFigure, withPoint, type Figure } from '../figures';
import { cornered, degreesOf, lettersOf, squared, type Corners } from '../geometry';
import { carriedBy, inPlane, namesOf, nameOfVector, onPaper, planeOf, planeUnder, snapped, type Plane, type Vector } from '../plane';

const triangle = (...points: number[]): Corners => ({ kind: 'triangle', points, size: 3, marks: 'degrees', letters: ['α', 'β', 'γ'] });
const side = fc.integer({ min: -400, max: 400 });

it('los nombres de los ejes no tocan las flechas', () => {
  const plane: Plane = { ...planeOf({ x: 0, y: 0, width: 300, height: 200, size: 3 }), names: ['tiempo', 'y'] }, [across, up] = namesOf(plane);
  // Un rabito, como el de la y, baja hasta media letra desde el centro; la línea ocupa media más. Cada letra mide algo más de media.
  expect(-(up!.y + up!.size * 0.5) - 1.5).toBeGreaterThan(up!.size * 0.2);
  expect(across!.x - across!.size * 0.5 * 'tiempo'.length / 2 - 1.5 - 300).toBeGreaterThan(across!.size * 0.2);
});
describe('ángulos', () => {
  it('un triángulo 3-4-5 mide lo que tiene que medir', () => expect(degreesOf(triangle(0, 0, 400, 0, 0, 300)).map((value) => value.toFixed(2))).toEqual(['90.00', '36.87', '53.13']));
  it('los de cualquier triángulo suman 180', () => fc.assert(fc.property(side, side, side, side, side, side, (ax, ay, bx, by, cx, cy) => {
    fc.pre(Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) > 50);
    expect(degreesOf(triangle(ax, ay, bx, by, cx, cy)).reduce((sum, value) => sum + value, 0)).toBeCloseTo(180, 6);
  })));
  it('al dibujarlo quedan grados enteros, y cerca de uno recto, recto', () => {
    expect(degreesOf(cornered('angle', [0, 0], [3, -200], 3))[0]).toBeCloseTo(90, 9);
    expect(degreesOf(cornered('angle', [0, 0], [-120, -80], 3))[0]).toBeCloseTo(146, 9); // atan(80/120) = 33,69
    const now = squared([0, 0, 100, 0, 0, -50], 1);
    expect(Math.hypot(now[2]!, now[3]!)).toBeCloseTo(100, 9); // el lado no cambia de largo
  });
  it('los rótulos son letras, grados o nada', () => {
    const texts = (marks: Corners['marks']) => lettersOf({ ...triangle(0, 0, 400, 0, 0, 300), marks }).map(({ text }) => text);
    expect([texts('none'), texts('letters'), texts('degrees')]).toEqual([[], ['α', 'β', 'γ'], ['90°', '37°', '53°']]);
  });
});

describe('planos y vectores', () => {
  const plane: Plane = planeOf({ x: 100, y: 100, width: 200, height: 100, size: 3 });
  const vector = (x: number, y: number, ex: number, ey: number, on = plane): Vector => { const [ax, ay] = onPaper(on, x, y), [bx, by] = onPaper(on, ex, ey); return { kind: 'vector', x: ax, y: ay, width: bx - ax, height: by - ay, size: 3, name: 'v', parts: true }; };
  it('el origen está en el centro, o abajo a la izquierda si solo hay positivos', () => {
    expect([onPaper(plane, 0, 0), onPaper(plane, 5, 5), onPaper({ ...plane, positive: true }, 0, 0), onPaper({ ...plane, positive: true }, 5, 5)]).toEqual([[200, 150], [300, 100], [100, 200], [300, 100]]);
  });
  it('ir y volver del plano no mueve nada', () => fc.assert(fc.property(side, side, fc.integer({ min: 1, max: 20 }), fc.integer({ min: 1, max: 20 }), fc.boolean(), (x, y, across, up, positive) => {
    const [px, py] = onPaper({ ...plane, across, up, positive }, ...inPlane({ ...plane, across, up, positive }, x, y));
    expect([px, py].map((value) => Math.round(value * 1e6) / 1e6 + 0)).toEqual([x + 0, y + 0]);
  })));
  it('los puntos van a las medias divisiones, y fuera del plano, libres', () => {
    expect(inPlane(plane, ...snapped([plane], 239, 121)).map((value) => value + 0)).toEqual([2, 3]);
    expect(snapped([plane], 900, 900)).toEqual([900, 900]);
  });
  it('un vector enseña sus componentes, y no su sitio', () => {
    const labels = (each: Vector, planes = [plane]) => nameOfVector(each, planes).labels.map(({ text }) => text);
    expect(labels(vector(1, 1, 4, -1))).toEqual(['v', '(3, -2)']);
    expect(labels(vector(1, 1, 4, -1), [])).toEqual(['v']);
    expect(labels({ ...vector(0, 0, 1, 1), name: '', parts: false })).toEqual([]);
  });
  it('al mover, estirar o dividir el plano, el vector sigue en sus coordenadas', () => {
    const v = vector(-1, 2, 3, 4), after: Plane = { ...plane, x: 0, width: 500, across: 10, positive: false }, moved = carriedBy(plane, after, v);
    expect(planeUnder([plane], v)).toBe(plane);
    expect([...inPlane(after, moved.x, moved.y), ...inPlane(after, moved.x + moved.width, moved.y + moved.height)].map((value) => Math.round(value * 1e6) / 1e6)).toEqual([-1, 2, 3, 4]);
  });
  it('tantas rayas como divisiones', () => {
    const count = (change: Partial<Plane>) => { const { thin, faint } = detailsOf({ ...plane, ...change }, []); return [thin.length, faint.length]; };
    expect([count({}), count({ across: 3, up: 2 }), count({ across: 3, up: 2, positive: true, grid: false })]).toEqual([[20, 20], [10, 10], [5, 0]]);
  });
});

it('se guardan y vuelven iguales, y lo dañado se arregla o se descarta', () => {
  const all = (['triangle', 'angle', 'plane', 'vector'] as const).map((kind) => plainFigure(drawn(kind, [10, 20], [110, 90], 3)));
  expect(JSON.parse(JSON.stringify(all)).flatMap(readFigure)).toEqual(all);
  const [corners, , plane] = all as [Figure, Figure, Figure];
  expect(readFigure({ ...plane, across: 999, up: 'x', names: 5 })[0]).toMatchObject({ across: 20, up: 5, names: ['', ''] });
  expect(readFigure({ ...corners, letters: 'x', marks: 'y' })[0]).toMatchObject({ marks: 'none' });
  expect(readFigure({ ...corners, points: [1, 2] })).toEqual([]);
});
it('la punta de un triángulo se mueve sola, y todo él se agranda', () => {
  const corners = drawn('triangle', [0, 0], [100, 80], 3), moved = withPoint(corners, 0, 0, -20);
  expect(moved).toMatchObject({ points: [0, -20, 100, 80, 0, 80] });
  expect(changeFigure(corners, { x: 0, y: 0, wide: 2, high: 2, dx: 0, dy: 0 })).toMatchObject({ points: [100, 0, 200, 160, 0, 160], size: 6 });
});
