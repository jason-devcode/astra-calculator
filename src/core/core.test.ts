import { describe, expect, it } from 'vitest';
import { Registry } from './registry';
import { createStore } from './store';

describe('Registry', () => {
  it('conserva el orden de inserción', () => {
    const registry = new Registry([{ id: 'b' }]).add({ id: 'a' });
    expect(registry.all().map((x) => x.id)).toEqual(['b', 'a']);
  });
  it('rechaza ids duplicados y desconocidos', () => {
    const registry = new Registry([{ id: 'a' }]);
    expect(() => registry.add({ id: 'a' })).toThrow('duplicado');
    expect(() => registry.get('z')).toThrow('desconocido');
  });
});

describe('createStore', () => {
  it('no avisa si el reductor devuelve el mismo estado', () => {
    const store = createStore({ n: 0 }, (s, add: number) => (add ? { n: s.n + add } : s));
    const seen: number[] = [];
    store.subscribe((s) => seen.push(s.n));
    store.dispatch(0);
    store.dispatch(2);
    expect(seen).toEqual([2]);
  });
  it('deja de avisar tras cancelar la suscripción', () => {
    const store = createStore(0, (s, add: number) => s + add);
    const seen: number[] = [];
    const stop = store.subscribe((s) => seen.push(s));
    store.dispatch(1);
    stop();
    store.dispatch(1);
    expect(seen).toEqual([1]);
    expect(store.state).toBe(2);
  });
});
