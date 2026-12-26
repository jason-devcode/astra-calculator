import { describe, expect, it } from 'vitest';
import type { KeyValueStore } from './contracts';
import type { Flow, Token } from './flow';
import { flowCodec, integerCodec, listCodec, persist, persistPart, restore, tokensCodec, type Codec } from './persist';
import { createStore } from './store';

/** Como el de verdad: lo que no sobreviva a JSON se pierde. */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  const writes: string[] = [];
  const storage: KeyValueStore = {
    get: (key) => JSON.parse(data[key] ?? 'null'),
    set(key, value) {
      writes.push(key);
      data[key] = JSON.stringify(value);
      return true;
    },
  };
  return { storage, writes };
}
const through = <T>(codec: Codec<T>, value: T) => codec.decode(JSON.parse(JSON.stringify(codec.encode(value))));

describe('códecs', () => {
  it('un entero grande no pierde cifras', () => {
    expect(through(integerCodec, 18446744073709551615n)).toBe(18446744073709551615n);
    expect(through(integerCodec, -5n)).toBe(-5n);
  });
  it('una expresión vuelve igual', () => {
    const tokens: Token<bigint>[] = [
      { type: 'open' }, { type: 'number', value: 2n }, { type: 'operator', id: 'add' }, { type: 'number', value: -3n }, { type: 'close' },
    ];
    expect(through(tokensCodec(integerCodec, (id) => id === 'add'), tokens)).toEqual(tokens);
  });
  it.each([['texto'], [{}], [[['x']]], [['desconocida']], [[7]], [[[null]]]])('rechaza una expresión dañada: %j', (raw) => {
    expect(tokensCodec(integerCodec, (id) => id === 'add').decode(raw)).toBeUndefined();
  });
  it('de una lista se salvan los elementos sanos, hasta el tope', () => {
    expect(listCodec(integerCodec, 3).decode(['1', 'x', null, '2', '3', '4'])).toEqual([1n, 2n, 3n]);
    expect(listCodec(integerCodec, 3).decode('nada')).toBeUndefined();
  });
});

describe('una cuenta a medias', () => {
  const codec = flowCodec(integerCodec, (id) => id === 'add');
  const flow = (tokens: Token<bigint>[], mode: Flow<bigint>['mode']): Flow<bigint> => ({ value: 7n, tokens, mode, repeat: null, note: undefined });
  const [two, add, open, close] = [{ type: 'number', value: 2n }, { type: 'operator', id: 'add' }, { type: 'open' }, { type: 'close' }] as const;
  it.each([
    ['nada pendiente', flow([], 'result')], ['2 + ▯', flow([two, add], 'waiting')], ['2 + 7', flow([two, add], 'typing')],
    ['(2 + (7', flow([open, two, add, open], 'typing')], ['(2 + 2)', flow([open, two, add, two, close], 'closed')],
    ['para repetir', { ...flow([], 'result'), repeat: { id: 'add', rhs: 3n } }],
  ])('%s vuelve igual', (_, value) => expect(through(codec, value)).toEqual(value));
  it.each([
    ['operador sin número', flow([add], 'waiting')], ['dos números seguidos', flow([two, two, add], 'typing')], ['dos operadores', flow([two, add, add], 'waiting')],
    ['paréntesis que sobra', flow([two, close], 'closed')], ['cerrado sin cerrar', flow([two, add], 'closed')], ['falta el operador', flow([two], 'typing')],
    ['espera sin nada', flow([], 'waiting')], ['repetir algo desconocido', { ...flow([], 'result'), repeat: { id: 'nada', rhs: 3n } }],
  ])('descarta: %s', (_, value) => expect(through(codec, value)).toBeUndefined());
  it('descarta lo que no es una cuenta', () => {
    for (const raw of [null, 7, 'x', {}, { value: '1', tokens: [], mode: 'otro', repeat: null }]) expect(codec.decode(raw)).toBeUndefined();
  });
});

describe('guardar y recuperar', () => {
  const codecs = { total: integerCodec };
  it('escribe solo cuando cambia lo que se guarda', () => {
    const { storage, writes } = memoryStorage();
    const store = createStore({ total: 1n, other: 0 }, (state, change: Partial<{ total: bigint; other: number }>) => ({ ...state, ...change }));
    const stop = persist(store, storage, codecs);
    store.dispatch({ other: 5 });
    expect(writes).toEqual([]);
    store.dispatch({ total: 2n });
    expect(writes).toEqual(['total']);
    expect(restore(storage, codecs)).toEqual({ total: 2n });
    stop();
    store.dispatch({ total: 3n });
    expect(writes).toHaveLength(1);
  });
  it('un grupo de datos se guarda junto cuando cambia cualquiera de ellos', () => {
    const { storage, writes } = memoryStorage();
    const store = createStore({ a: 1, b: 1, c: 1 }, (state, change: Partial<{ a: number; b: number; c: number }>) => ({ ...state, ...change }));
    persistPart(store, storage, 'group', ['a', 'b'], (state) => ({ a: state.a, b: state.b }));
    store.dispatch({ c: 2 });
    expect(writes).toEqual([]);
    store.dispatch({ b: 3 });
    expect(storage.get('group')).toEqual({ a: 1, b: 3 });
  });
  it('lo que falta o está dañado se omite', () => {
    expect(restore(memoryStorage().storage, codecs)).toEqual({});
    expect(restore(memoryStorage({ total: '{"a":1}' }).storage, codecs)).toEqual({});
  });
});
