import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { codec, ENTRY_LIMIT, initialState, NOTE_LIMIT, reduce, type Action, type State } from '../model';

const at = 1_800_000_000_000;
const calc = (expression: string): Action => ({ type: 'add', at, calculation: { calculator: 'prueba', expression, result: '42' } });
const play = (...actions: Action[]): State => actions.reduce(reduce, initialState);
const current = (state: State) => state.sheets.find(({ id }) => id === state.current)!;

describe('hojas', () => {
  it('guarda cuentas en la hoja abierta, la más reciente primero', () => {
    const { entries } = current(play(calc('6 × 7'), calc('40 + 2')));
    expect(entries.map(({ calculation }) => calculation?.expression)).toEqual(['40 + 2', '6 × 7']);
    expect(new Set(entries.map(({ id }) => id)).size).toBe(2);
  });
  it('cada cuenta lleva su nota, y también hay notas sueltas', () => {
    const one = play(calc('6 × 7'));
    const { id } = current(one).entries[0]!;
    const state = [{ type: 'note', id, text: 'baldosas del baño' }, { type: 'write', at }].reduce(reduce as (s: State, a: any) => State, one);
    expect(current(state).entries.map(({ note, calculation }) => [note, calculation?.result])).toEqual([['', undefined], ['baldosas del baño', '42']]);
  });
  it('hay varias hojas y cada una guarda lo suyo', () => {
    let state = play(calc('1 + 1'), { type: 'title', text: 'Reforma' }, { type: 'create' }, calc('2 + 2'));
    expect(state.sheets.map(({ title, entries }) => [title, entries.length])).toEqual([['', 1], ['Reforma', 1]]);
    state = reduce(state, { type: 'open', id: state.sheets[1]!.id });
    expect(current(state).title).toBe('Reforma');
  });
  it('una hoja vacía no se repite al pedir otra nueva', () => {
    expect(play({ type: 'create' }, { type: 'create' }).sheets).toHaveLength(1);
  });
});

describe('borrar y deshacer', () => {
  it('una cuenta vuelve a su sitio con su nota', () => {
    const before = play(calc('a'), calc('b'), calc('c'));
    const { id } = current(before).entries[1]!;
    const removed = reduce(before, { type: 'remove', id });
    expect(current(removed).entries).toHaveLength(2);
    expect(reduce(removed, { type: 'undo' }).sheets).toEqual(before.sheets);
  });
  it('una hoja entera también, y nunca se queda sin ninguna', () => {
    const before = play({ type: 'title', text: 'Única' }, calc('a'));
    const removed = reduce(before, { type: 'removeSheet' });
    expect(removed.sheets).toHaveLength(1);
    expect(current(removed).entries).toEqual([]);
    const back = reduce(removed, { type: 'undo' });
    expect(back.sheets).toEqual(before.sheets);
    expect(back.current).toBe(before.current);
  });
  it('no se deshace algo viejo tras seguir trabajando', () => {
    const removed = reduce(play(calc('a')), { type: 'removeSheet' });
    const later = reduce(removed, calc('nueva'));
    expect(reduce(later, { type: 'undo' })).toBe(later);
  });
});

describe('guardar', () => {
  const through = (state: State) => codec.decode(JSON.parse(JSON.stringify(codec.encode(state))));
  it('todo vuelve igual', () => {
    const state = play(calc('a'), { type: 'title', text: 'Uno' }, { type: 'create' }, calc('b'), { type: 'write', at });
    expect(through(state)).toEqual({ ...state, removed: null });
  });
  it('también lo necesario para reabrir una cuenta; si es enorme se pierde eso, no la cuenta', () => {
    const add = (data: unknown): Action => ({ type: 'add', at, calculation: { calculator: 'prueba', expression: 'x', result: '', data } });
    const back = (data: unknown) => current(through(play(add(data)))!).entries[0]!.calculation;
    expect(back({ filas: ['x'] })).toEqual({ calculator: 'prueba', expression: 'x', result: '', data: { filas: ['x'] } });
    expect(back('x'.repeat(60_000))).toEqual({ calculator: 'prueba', expression: 'x', result: '' });
  });
  it('de unos datos dañados se salva lo sano', () => {
    const good = codec.encode(play(calc('a'), { type: 'title', text: 'Uno' })) as { sheets: any[]; current: number };
    const [sheet] = good.sheets;
    const decoded = codec.decode({ current: 99, sheets: [null, { ...sheet, entries: [7, { note: 3 }, ...sheet.entries] }, { title: 5 }] })!;
    expect(decoded.sheets).toEqual(good.sheets);
    expect(decoded.current).toBe(sheet.id);
    for (const raw of [null, 7, { sheets: [] }, { sheets: 'x' }]) expect(codec.decode(raw)).toBeUndefined();
  });
  it('limita lo que puede crecer', () => {
    const { id } = current(play(calc('a'))).entries[0]!;
    expect(current(play(calc('a'), { type: 'note', id, text: 'x'.repeat(NOTE_LIMIT + 9) })).entries[0]!.note).toHaveLength(NOTE_LIMIT);
    let state = initialState;
    for (let i = 0; i < ENTRY_LIMIT + 5; i++) state = reduce(state, calc(String(i)));
    // Nunca se tira una nota en silencio: al llegar al tope no entran más.
    expect(current(state).entries).toHaveLength(ENTRY_LIMIT);
    expect(current(state).entries.at(-1)!.calculation!.expression).toBe('0');
    expect(state.full).toBe(true);
  });
});

it('ninguna secuencia deja las hojas en un estado imposible', () => {
  const id = fc.nat(12);
  const action: fc.Arbitrary<Action> = fc.oneof(
    fc.constant(calc('x')), fc.constantFrom<Action[]>({ type: 'write', at }, { type: 'create' }, { type: 'removeSheet' }, { type: 'undo' }),
    fc.record({ type: fc.constant('open' as const), id }), fc.record({ type: fc.constant('remove' as const), id }),
    fc.record({ type: fc.constant('note' as const), id, text: fc.string() }), fc.record({ type: fc.constant('title' as const), text: fc.string() }),
  );
  return fc.assert(fc.property(fc.array(action, { maxLength: 40 }), (actions) => {
    const state = play(...actions);
    expect(current(state)).toBeDefined();
    const ids = state.sheets.flatMap((sheet) => [sheet.id, ...sheet.entries.map((entry) => entry.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(codec.decode(JSON.parse(JSON.stringify(codec.encode(state))))).toEqual({ ...state, removed: null, full: false });
  }));
});
