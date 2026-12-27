import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { pageCodec } from '../codecs';
import { initialState, pick, reduce, type Action, type State } from '../engine';
import { changeFigure, drawn, frameOfFigure, freehand, linesOfFigure, readFigure, SHAPES, touchesFigure, type Figure } from '../figures';
import { touched } from '../pen';
import { shifted } from '../transform';

const box: Figure = { kind: 'box', x: 10, y: 20, width: 100, height: 50, size: 3 };
const note: Figure = { kind: 'text', x: 0, y: 200, width: 80, height: 26, size: 20, text: 'ver página 3' };
const add = (figure: Figure): Action => ({ type: 'figure', figure });
const after = (...actions: Action[]): State => actions.reduce(reduce, initialState);

describe('las figuras', () => {
  it('se arrastran en cualquier sentido, y solo a flechas y líneas les importa cuál', () => {
    expect(drawn('box', [100, 80], [40, 20], 3)).toEqual({ kind: 'box', x: 40, y: 20, width: 60, height: 60, size: 3 });
    expect(drawn('arrow', [100, 80], [40, 20], 3)).toMatchObject({ x: 100, y: 80, width: -60, height: -60 });
  });
  it('ninguna se sale de lo arrastrado, salvo las puntas de flecha, y un ángulo, que lleva su otro lado a la derecha', () => fc.assert(fc.property(
    fc.constantFrom(...SHAPES), fc.integer({ min: -500, max: 500 }), fc.integer({ min: -500, max: 500 }), fc.integer({ min: 5, max: 400 }), fc.integer({ min: 5, max: 400 }), (kind, x, y, width, height) => {
      const { left, top, right, bottom } = frameOfFigure(drawn(kind, [x, y], [x + width, y + height], 3)), over = kind === 'arrow' || kind === 'vector' || kind === 'plane' ? 20 : kind === 'angle' ? 1e4 : 0.01;
      expect(Math.min(left - x, top - y, x + width - right, y + height - bottom)).toBeGreaterThanOrEqual(-over);
    },
  )));
  it('la punta de la flecha está donde se suelta', () => expect(linesOfFigure(drawn('arrow', [0, 0], [100, 0], 3))[1]!.slice(2, 4)).toEqual([100, 0]));
  it('se tocan por su línea, y un texto por cualquier parte', () => {
    expect([touchesFigure(box, 10, 45, 4, touched), touchesFigure(box, 60, 45, 4, touched)]).toEqual([true, false]);
    expect(touchesFigure(note, 40, 212, 4, touched)).toBe(true);
  });
});

describe('en la hoja', () => {
  const stroke: Action = { type: 'draw', stroke: [0, 0, 0, 40] };
  it('no son trazos: una expresión no las lleva, y al borrar trazos siguen', () => {
    const state = after(stroke, add(box), add(note));
    expect(state.page.strokes).toHaveLength(1);
    expect(pick(state.page, [0])).not.toHaveProperty('figures');
    expect(reduce(state, { type: 'erase', gone: [0] }).page.figures).toEqual([box, note]);
  });
  it('se borran, se cambian, se mueven con lo demás y se deshacen', () => {
    const state = after(stroke, add(box), add(note)), longer: Figure = { ...note, text: 'ver página 4' } as Figure;
    expect(reduce(state, { type: 'erase', gone: [], figures: [box] }).page.figures).toEqual([note]);
    expect(reduce(state, { type: 'figure', figure: longer, instead: note }).page.figures).toEqual([box, longer]);
    const moved = reduce(state, { type: 'move', strokes: [0], to: [[5, 5, 5, 45]], figures: new Map([[box, changeFigure(box, shifted(5, 5))]]) });
    expect(moved.page.figures![0]).toMatchObject({ x: 15, y: 25 });
    expect(reduce(moved, { type: 'undo' }).page).toEqual(state.page); // todo en un solo paso
  });
  it('un trazo de dibujo se guarda con lo que se apretó, y sigue sin ser un trazo de escribir', () => {
    const wavy = Array.from({ length: 40 }, (_, i) => [i * 5, 50 + Math.sin(i / 3) * 20]).flat(), line = freehand(wavy, wavy.filter((_, i) => i % 2 === 0).map(() => 0.4), 5, false, 1);
    const { page } = after(add(line));
    expect([page.strokes.length, line.points.length < wavy.length, line.force!.length * 2 === line.points.length]).toEqual([0, true, true]);
    expect(pageCodec.decode(JSON.parse(JSON.stringify(pageCodec.encode(page))))!.figures![0]).toMatchObject({ kind: 'free', size: 5, force: line.force });
    expect(linesOfFigure(freehand([0, 0, 50, 1, 100, 0], undefined, 5, true, 1))[0]).toEqual([0, 0, 100, 0]); // el trazo inteligente también vale aquí
    expect([{ ...line, points: [1] }, { ...line, points: 'x' }, { ...line, size: -1 }].flatMap(readFigure)).toEqual([]);
  });
  it('se guardan, y lo dañado se descarta sin perder lo demás', () => {
    const { page } = after(add(box), add(note));
    expect(pageCodec.decode(JSON.parse(JSON.stringify(pageCodec.encode(page))))).toEqual(page);
    expect([{ ...box, kind: 'x' }, { ...box, size: 0 }, { ...note, text: 5 }, { ...box, x: null }, null].flatMap(readFigure)).toEqual([]);
  });
});
