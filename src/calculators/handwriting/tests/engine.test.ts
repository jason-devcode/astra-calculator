import { describe, expect, it } from 'vitest';
import { pageCodec } from '../codecs';
import { emptyPage, fixOf, initialState, isPrinted, pick, reduce, STROKES, wordOf, type Action, type State } from '../engine';

const stroke = (x: number) => [x, 0, x, 40];
const draw = (x: number): Action => ({ type: 'draw', stroke: stroke(x) });
const after = (...actions: Action[]): State => actions.reduce(reduce, initialState);
const scratch = (left: number, right: number): Action => ({ type: 'draw', stroke: Array.from({ length: 8 }, (_, i) => [i % 2 ? right : left, 2 + i * 5]).flat() });

describe('la página', () => {
  it('guarda los trazos en el orden en que se hacen', () => expect(after(draw(0), draw(50)).page.strokes).toEqual([stroke(0), stroke(50)]));
  it('deshacer quita el último, y repetido llega al principio', () => {
    expect(after(draw(0), draw(50), { type: 'undo' }).page.strokes).toEqual([stroke(0)]);
    expect(after(draw(0), { type: 'undo' }, { type: 'undo' }).page).toEqual(initialState.page);
  });
  it('borrar todo se puede deshacer', () => {
    expect(after(draw(0), { type: 'clear' }).page.strokes).toEqual([]);
    expect(after(draw(0), { type: 'clear' }, { type: 'undo' }).page.strokes).toEqual([stroke(0)]);
  });
  it('tachar quita lo tachado sin dejar el tachón, y se deshace', () => {
    expect(after(draw(20), draw(300), scratch(0, 60)).page.strokes).toEqual([stroke(300)]);
    expect(after(draw(20), draw(300), scratch(0, 60), { type: 'undo' }).page.strokes).toHaveLength(2);
  });
  it('tiene un límite, y al llegar no pierde lo escrito', () => {
    const full = after(...Array.from({ length: STROKES }, (_, i) => draw(i * 50)));
    expect(reduce(full, draw(1))).toBe(full);
  });
});

describe('las correcciones', () => {
  const fix = (strokes: number[], label: string): Action => ({ type: 'fix', fix: { strokes, label } });
  it('valen para esos trazos, en cualquier orden, y no para otros', () => {
    const { fixes } = after(draw(0), draw(50), fix([0, 1], '\\times')).page;
    expect(fixOf(fixes, [1, 0])).toBe('\\times');
    expect(fixOf(fixes, [0])).toBeUndefined();
  });
  it('la última sustituye a la anterior', () => expect(after(draw(0), fix([0], '1'), fix([0], 'l')).page.fixes).toEqual([{ strokes: [0], label: 'l' }]));
  it('siguen a sus trazos cuando se tacha otra cosa', () => {
    const { page } = after(draw(20), draw(300), fix([1], 'l'), scratch(0, 60));
    expect(page).toEqual({ strokes: [stroke(300)], nibs: [null], fixes: [{ strokes: [0], label: 'l' }], words: [], bonds: [] });
  });
  it('desaparecen con sus trazos', () => expect(after(draw(20), fix([0], 'l'), scratch(0, 60)).page.fixes).toEqual([]));
});

it('añadir una guardada la suma a la hoja con sus correcciones, y deshacer la quita', () => {
  const kept = after(draw(80), { type: 'fix', fix: { strokes: [0], label: 'l' } }).page, state = after(draw(0), { type: 'add', page: kept });
  expect(state.page).toEqual({ strokes: [stroke(0), stroke(80)], nibs: [null, null], fixes: [{ strokes: [1], label: 'l' }], words: [], bonds: [] });
  expect(reduce(state, { type: 'undo' }).page.strokes).toEqual([stroke(0)]);
});

describe('lápiz, goma y rehacer', () => {
  it('rehacer devuelve lo deshecho, hasta que se hace otra cosa', () => {
    const two = after(draw(0), draw(50)), back = reduce(reduce(two, { type: 'undo' }), { type: 'undo' });
    expect(back.page.strokes).toEqual([]);
    expect(reduce(reduce(back, { type: 'redo' }), { type: 'redo' }).page).toEqual(two.page);
    expect(reduce(back, draw(90)).next).toEqual([]);
    expect(reduce(two, { type: 'redo' })).toBe(two);
  });
  it('la goma borra lo tocado de una vez, y sin tocar nada no cuenta', () => {
    const state = after(draw(0), draw(50), draw(99), { type: 'erase', gone: [0, 2] });
    expect(state.page.strokes).toEqual([stroke(50)]);
    expect(reduce(state, { type: 'undo' }).page.strokes).toHaveLength(3);
    expect(reduce(state, { type: 'erase', gone: [] })).toBe(state);
  });
  it('cada trazo recuerda su grosor, también al borrar otros y al guardar', () => {
    const pen = (x: number, size: number): Action => ({ type: 'draw', stroke: stroke(x), nib: { size, force: [0.25, 0.75] } });
    const { page } = after(draw(0), pen(50, 4), pen(99, 12), { type: 'erase', gone: [1] });
    expect(page.nibs).toEqual([null, { size: 12, force: [0.25, 0.75] }]);
    expect(pageCodec.decode(JSON.parse(JSON.stringify(pageCodec.encode(page))))).toEqual(page);
  });
  it('un grosor dañado se cambia por el corriente, sin perder el trazo', () => {
    expect(pageCodec.decode({ strokes: [[1, 2], [3, 4]], fixes: [], nibs: [['x'], [7, 5, 5]] })).toEqual({ strokes: [[1, 2], [3, 4]], fixes: [], words: [], bonds: [], nibs: [null, { size: 7 }] });
  });
});

describe('cada expresión guarda lo suyo', () => {
  const type = (strokes: number[], text: string): Action => ({ type: 'type', strokes, text });
  const said = (label: string) => ({ read: ['x'], tokens: [label], sure: [0] });
  it('escribir el LaTeX se deshace de una vez, y se guarda con la hoja', () => {
    const state = after(draw(0), type([0], 'x'), type([0], 'x^'), type([0], 'x^2'));
    expect(wordOf(state.page.words, [0])?.typed).toBe('x^2');
    expect(pageCodec.decode(JSON.parse(JSON.stringify(pageCodec.encode(state.page))))).toEqual(state.page);
    expect(reduce(state, { type: 'undo' }).page).toEqual(after(draw(0)).page);
  });
  it('corregir una no toca la otra', () => {
    const { words } = after(draw(0), draw(500), type([0], 'a'), { type: 'say', strokes: [1], said: said('y') }).page;
    expect([wordOf(words, [0])?.typed, wordOf(words, [1])?.said?.tokens]).toEqual(['a', ['y']]);
  });
  it('al cambiar sus trazos, lo escrito a mano deja de valer y las correcciones siguen', () => {
    const { words } = after(draw(0), draw(50), { type: 'say', strokes: [0, 1], said: said('y') }, type([0, 1], 'a'), draw(99)).page;
    expect(wordOf(words, [0, 1])?.typed).toBe('a');
    expect(wordOf(words, [0, 1, 2])).toEqual({ strokes: [0, 1], said: said('y') });
    expect(after(draw(20), draw(300), type([0, 1], 'x'), scratch(0, 60)).page.words).toEqual([]);
  });
  it('sin trazos no hay fórmula que escribir', () => expect(after(type([], 'x'))).toBe(initialState));
  it('separar una se lleva lo suyo, con los trazos numerados de nuevo', () => {
    const { page } = after(draw(0), draw(50), draw(99), type([1, 2], 'a'), { type: 'fix', fix: { strokes: [2], label: 'l' } });
    expect(pick(page, [1, 2])).toEqual({ strokes: [stroke(50), stroke(99)], nibs: [null, null], fixes: [{ strokes: [1], label: 'l' }], words: [{ strokes: [0, 1], typed: 'a' }], bonds: [] });
  });
});

describe('formar una expresión a mano', () => {
  const bond = (strokes: number[], ...rest: number[][]): Action => ({ type: 'bond', strokes, rest });
  it('separa unos trazos de los demás, y se guarda y se deshace', () => {
    const state = after(draw(0), draw(20), draw(40), bond([0, 1], [2]));
    expect(state.page.bonds).toEqual([[0, 1], [2]]);
    expect(pageCodec.decode(JSON.parse(JSON.stringify(pageCodec.encode(state.page))))).toEqual(state.page);
    expect(reduce(state, { type: 'undo' }).page.bonds).toEqual([]);
  });
  it('un trazo está en una sola, y al borrarlo sale de ella', () => {
    expect(after(draw(0), draw(20), draw(40), bond([0, 1]), bond([1, 2])).page.bonds).toEqual([[0], [1, 2]]);
    expect(after(draw(0), draw(20), draw(40), bond([1, 2]), { type: 'erase', gone: [0, 1] }).page.bonds).toEqual([[0]]);
  });
});

describe('una expresión en LaTeX', () => {
  const print = (strokes: number[], rest: number[][], on = true): Action => ({ type: 'print', strokes, rest, on });
  it('sus trazos y correcciones siguen ahí, y vuelve a la letra', () => {
    const state = after(draw(0), draw(20), draw(40), { type: 'type', strokes: [0, 1], text: 'x' }, print([0, 1], [[2]]));
    expect(isPrinted(state.page, [0, 1])).toBe(true);
    expect(wordOf(state.page.words, [0, 1])?.typed).toBe('x');
    expect(pageCodec.decode(JSON.parse(JSON.stringify(pageCodec.encode(state.page))))).toEqual(state.page);
    const back = reduce(state, print([0, 1], [], false)).page;
    expect([isPrinted(back, [0, 1]), wordOf(back.words, [0, 1])?.typed, back.strokes.length]).toEqual([false, 'x', 3]);
  });
  it('corregirla no la saca de LaTeX, y borrarle un trazo sí', () => {
    const state = after(draw(0), draw(300), print([0, 1], []));
    expect(isPrinted(reduce(state, { type: 'type', strokes: [0, 1], text: 'y' }).page, [0, 1])).toBe(true);
    expect(isPrinted(reduce(state, { type: 'erase', gone: [0] }).page, [0])).toBe(false);
  });
});

describe('una foto', () => {
  const photo = (count: number): Action => ({ type: 'add', page: { ...emptyPage, strokes: Array.from({ length: count }, (_, i) => [0, i, i + 1, i]), nibs: Array.from({ length: count }, () => ({ size: 4, photo: true })) } });
  it('se completa a mano y se guarda: de cada trazo se sabe si es de foto', () => {
    const { page } = after(photo(1), draw(50));
    expect(page.nibs).toEqual([{ size: 4, photo: true }, null]);
    expect(pageCodec.decode(JSON.parse(JSON.stringify(pageCodec.encode(page))))).toEqual(page);
  });
  it('con demasiados trazos se queda con los mayores', () => {
    const { strokes } = after(photo(STROKES + 50)).page;
    expect([strokes.length, strokes[0]]).toEqual([STROKES, [0, 50, 51, 50]]);
  });
});

describe('lo guardado', () => {
  it('vuelve igual', () => {
    const { page } = after(draw(0), draw(50), { type: 'fix', fix: { strokes: [1], label: '1' } });
    expect(pageCodec.decode(JSON.parse(JSON.stringify(pageCodec.encode(page))))).toEqual(page);
  });
  it.each([[null], ['x'], [{ strokes: [[1]], fixes: [] }], [{ strokes: [[1, null]], fixes: [] }], [{ strokes: 5 }]])('dañado se descarta: %j', (raw) => {
    expect(pageCodec.decode(raw)).toBeUndefined();
  });
  it('una corrección de trazos que no existen se descarta sola', () => {
    expect(pageCodec.decode({ strokes: [[1, 2]], fixes: [{ strokes: [5], label: 'x' }, { strokes: [0], label: '.' }] })).toEqual({ strokes: [[1, 2]], nibs: [null], words: [], bonds: [], fixes: [{ strokes: [0], label: '.' }] });
  });
  it('una hoja de la 0.1 se abre con sus correcciones', () => {
    expect(pageCodec.decode({ strokes: [[1, 2], [3, 4]], fixes: [], typed: 'x^2', photo: true })).toEqual({ strokes: [[1, 2], [3, 4]], nibs: [{ size: 4, photo: true }, { size: 4, photo: true }], fixes: [], words: [{ strokes: [0, 1], typed: 'x^2' }], bonds: [] });
  });
});
