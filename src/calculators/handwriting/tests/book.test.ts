import { describe, expect, it } from 'vitest';
import type { KeyValueStore } from '@/core/contracts';
import { blockOf, currentOf, exportItems, exportSession, importFile, initialState, isLayer, ITEMS, layersOf, reduce, restoreBook, saveBook, visibleOf, type Action, type State } from '../book';

const draw = (x: number): Action => ({ type: 'draw', stroke: [x, 0, x, 40] });
const after = (...actions: Action[]): State => actions.reduce(reduce, initialState);
const names = ({ book }: State): string[] => book.items.map((item) => `${isLayer(item) && item.inside ? '>' : ''}${item.name || item.id}`);
const layer = (name: string): Action => ({ type: 'layer', name }), folder = (name: string): Action => ({ type: 'folder', name });
/** Un almacén que cuenta lo que se escribe. */
function memory(): KeyValueStore & { writes: string[] } {
  const kept = new Map<string, string>(), writes: string[] = [];
  return { writes, get: (key) => JSON.parse(kept.get(key) ?? 'null'), set: (key, value) => { writes.push(key); kept.set(key, JSON.stringify(value)); return true; } };
}

describe('capas', () => {
  it('se escribe en la actual, y las demás no cambian', () => {
    const state = after(draw(0), layer('b'), draw(50), draw(99));
    expect(layersOf(state.book).map(({ page }) => page.strokes.length)).toEqual([2, 1]);
    expect(state.page).toBe(currentOf(state.book).page);
  });
  it('la nueva va encima de la actual, y se ven de abajo arriba', () => {
    const state = after(layer('b'), { type: 'use', id: 1 }, layer('c'));
    expect(names(state)).toEqual(['b', 'c', '1']);
    expect(visibleOf(state.book).map(({ name, id }) => name || id)).toEqual([1, 'c', 'b']);
  });
  it('deshacer cuenta para todas, y cambiar de capa no es un paso', () => {
    const state = after(draw(0), layer('b'), draw(50), { type: 'use', id: 1 }, { type: 'undo' });
    expect(layersOf(state.book).map(({ page }) => page.strokes.length)).toEqual([0, 1]);
    expect(reduce(state, { type: 'redo' }).book.items).toEqual(after(draw(0), layer('b'), draw(50)).book.items);
  });
  it('nunca se queda sin ninguna, y al quitar la actual pasa a otra', () => {
    const one = after(draw(0), { type: 'drop', id: 1 });
    expect([layersOf(one.book).length, one.page.strokes.length]).toEqual([1, 0]);
    const two = after(draw(0), layer('b'), { type: 'drop', id: 2 });
    expect([two.book.current, two.page.strokes.length]).toEqual([1, 1]);
  });
  it('hay un límite', () => {
    const full = after(...Array.from({ length: ITEMS + 5 }, () => layer('x')));
    expect(full.book.items).toHaveLength(ITEMS);
  });
});

describe('carpetas', () => {
  // Una carpeta arriba con dos dentro, y otra capa fuera.
  const base = after(layer('b'), layer('c'), folder('F'), { type: 'indent', id: 3 }, { type: 'indent', id: 2 });
  it('ocultar una carpeta oculta lo que lleva dentro', () => {
    expect(names(base)).toEqual(['F', '>c', '>b', '1']);
    expect(visibleOf(reduce(base, { type: 'hide', id: 4 }).book).map(({ id }) => id)).toEqual([1]);
  });
  it('se mueve con lo suyo', () => expect(names(reduce(base, { type: 'shift', id: 4, by: 1 }))).toEqual(['1', 'F', '>c', '>b']));
  it('se exporta con lo suyo, y una capa va sola', () => expect([4, 3, 1].map((id) => blockOf(base.book.items, id).map((item) => item.id))).toEqual([[4, 3, 2], [3], [1]]));
  it('al quitarla, lo de dentro queda fuera', () => expect(names(reduce(base, { type: 'drop', id: 4 }))).toEqual(['c', 'b', '1']));
  it('sin carpeta encima no se puede estar dentro', () => expect(names(after({ type: 'indent', id: 1 }))).toEqual(['1']));
});

describe('guardar y llevar', () => {
  it('vuelve igual, y escribir en una capa no vuelve a guardar las demás', () => {
    const storage = memory(), one = after(draw(0), layer('b'), folder('F'), draw(50));
    saveBook(storage, initialState.book, one.book);
    expect(restoreBook(storage).book).toEqual(one.book);
    storage.writes.length = 0;
    saveBook(storage, one.book, reduce(one, draw(99)).book);
    expect(storage.writes).toEqual(['book', 'page.2']);
  });
  it('la hoja de la 0.1 es la primera capa', () => {
    const storage = memory();
    storage.set('page', { strokes: [[1, 2, 3, 4]], fixes: [] });
    expect(restoreBook(storage).page.strokes).toEqual([[1, 2, 3, 4]]);
  });
  it('exportadas e importadas se suman a las que hay', () => {
    const source = after(draw(0), layer('b'), draw(50)), { items } = importFile(exportItems(source.book.items));
    const state = after(draw(7), { type: 'import', items });
    expect(names(state)).toEqual(['b', '3', '1']);
    expect(layersOf(state.book).map(({ page }) => page.strokes[0]![0])).toEqual([50, 0, 7]);
    expect(new Set(state.book.items.map(({ id }) => id)).size).toBe(3);
  });
  it.each(['', '{', '[]', '{"app":"otra","items":[]}', '{"app":"astra-handwriting","items":[{"id":1,"name":"x"}]}'])('un archivo ajeno no trae nada: %s', (text) => expect(importFile(text)).toEqual({ items: [] }));
  it('la sesión vuelve entera, en lugar de lo que había, y se puede deshacer', () => {
    const before = after(draw(0), folder('F'), layer('b'), draw(50), { type: 'use', id: 1 }), desk = { paper: { kind: 'lines' }, full: true };
    const { session } = importFile(exportSession(before.book, desk));
    expect(session).toEqual({ book: before.book, desk });
    const other = after(draw(7)), opened = reduce(other, { type: 'open', book: session!.book });
    expect(opened.book).toEqual(before.book);
    expect(reduce(opened, { type: 'undo' }).book).toEqual(other.book);
  });
  it('unas capas sueltas no son una sesión', () => expect(importFile(exportItems(after(draw(0)).book.items)).session).toBeUndefined());
  it('una sesión dañada se queda en las capas que se entiendan', () => {
    const text = JSON.stringify({ ...JSON.parse(exportSession(after(draw(0), layer('b')).book, {})), current: 'x' });
    expect(importFile(text).session?.book.current).toBe(2);
    const twice = JSON.parse(text); twice.items[1].id = twice.items[0].id;
    expect(importFile(JSON.stringify(twice))).toMatchObject({ items: [{}, {}] });
    expect(importFile(JSON.stringify(twice)).session).toBeUndefined();
  });
});
