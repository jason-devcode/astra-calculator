import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { initialState, reduce } from '../engine';
import { changeFigure, frameOfFigure, pointsOfFigure, withPoint, type Figure } from '../figures';
import { frameOf } from '../ink';
import { changeStroke, cornersOf, growth, resized, shifted } from '../transform';

const frame = { left: 10, top: 20, right: 110, bottom: 70 };
const box: Figure = { kind: 'box', x: 10, y: 20, width: 100, height: 50, size: 3 };

describe('cambiar de tamaño', () => {
  it('la esquina va con el dedo y la contraria no se mueve', () => {
    const change = resized(frame, 2, 50, 25, true);
    expect(changeStroke(change, [10, 20, 110, 70])).toEqual([10, 20, 160, 95]);
    expect(changeStroke(resized(frame, 0, -10, -10, true), [10, 20, 110, 70]).map((value) => Math.round(value) + 0)).toEqual([0, 10, 110, 70]);
  });
  it('sin permiso para deformarse, conserva la forma y engorda con ella', () => {
    const change = resized(frame, 2, 100, 50, false);
    expect(changeStroke(change, [10, 20, 60, 45, 110, 70])).toEqual([10, 20, 110, 70, 210, 120]);
    expect([growth(change), growth(resized(frame, 2, 9, 0, true)), growth(shifted(5, 5))]).toEqual([2, 1, 1]);
  });
  it('nunca se da la vuelta ni desaparece, se arrastre a donde se arrastre', () => fc.assert(fc.property(
    fc.integer({ min: 0, max: 3 }), fc.integer({ min: -900, max: 900 }), fc.integer({ min: -900, max: 900 }), fc.boolean(), (corner, dx, dy, free) => {
      const [left, top, right, bottom] = changeStroke(resized(frame, corner, dx, dy, free), [10, 20, 110, 70]) as [number, number, number, number], fixed = cornersOf(frame)[(corner + 2) % 4]!;
      expect(right).toBeGreaterThan(left);
      expect(bottom).toBeGreaterThan(top);
      expect([left, right].some((x) => Math.abs(x - fixed[0]) < 1e-9) && [top, bottom].some((y) => Math.abs(y - fixed[1]) < 1e-9)).toBe(true);
    },
  )));
  it('una raya sin alto también se alarga', () => expect(changeStroke(resized({ left: 0, top: 5, right: 100, bottom: 5 }, 2, 100, 30, false), [0, 5, 100, 5])).toEqual([0, 5, 200, 5]));
});

describe('figuras', () => {
  it('una caja se deforma sin engordar, y un texto crece con su letra', () => {
    expect(changeFigure(box, resized(frame, 2, 100, 0, true))).toEqual({ ...box, width: 200 });
    const text: Figure = { kind: 'text', x: 10, y: 20, width: 100, height: 50, size: 20, text: 'hola' };
    expect(changeFigure(text, resized(frame, 2, 100, 50, false))).toEqual({ ...text, width: 200, height: 100, size: 40 });
  });
  it('de una flecha se mueve una punta, y la otra se queda', () => {
    const arrow: Figure = { kind: 'arrow', x: 0, y: 0, width: 50, height: 50, size: 3 };
    expect(pointsOfFigure(arrow)).toEqual([0, 0, 50, 50]);
    expect(withPoint(arrow, 0, 10, 0)).toEqual({ ...arrow, x: 10, y: 0, width: 40, height: 50 });
    expect(withPoint(arrow, 1, 80, 0)).toEqual({ ...arrow, width: 80, height: 0 });
    expect(pointsOfFigure(box)).toEqual([]);
    expect(frameOfFigure(box)).toEqual(frame);
  });
});

it('lo escrito cambia con su grosor en un solo paso', () => {
  const one = reduce(initialState, { type: 'draw', stroke: [0, 0, 40, 0], nib: { size: 5, force: [0.5, 0.5] } });
  const two = reduce(one, { type: 'move', strokes: [0], to: [[0, 0, 80, 0]], grows: 2 });
  expect([frameOf(two.page.strokes).right, two.page.nibs[0]]).toEqual([80, { size: 10, force: [0.5, 0.5] }]);
  expect(reduce(two, { type: 'undo' }).page).toEqual(one.page);
});

it('al ajustar un trazo la expresión sigue siendo una, y se olvida el LaTeX escrito a mano, no lo demás', () => {
  const draw = (x: number) => ({ type: 'draw', stroke: [x, 0, x, 40] }) as const, said = { read: ['1'], tokens: ['l'], sure: [0] };
  let state = [draw(0), draw(20), draw(900)].reduce(reduce, initialState);
  state = reduce(reduce(state, { type: 'say', strokes: [0, 1], said }), { type: 'type', strokes: [0, 1], text: '11' });
  const next = reduce(state, { type: 'move', strokes: [1], to: [[400, 0, 400, 40]], together: [0, 1] });
  expect(next.page.bonds).toEqual([[0, 1]]);
  expect(next.page.words).toEqual([{ strokes: [0, 1], said }]);
  expect(reduce(next, { type: 'undo' }).page).toEqual(state.page);
});
