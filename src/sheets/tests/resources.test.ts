import { expect, it } from 'vitest';
import { codec, ENTRY_LIMIT, initialState, reduce, type State } from '../model';
import { createPresenter } from '../presenter';

const SLACK = process.env['CI'] ? 3 : 1; // las máquinas de GitHub son compartidas y más lentas
const at = 1_800_000_000_000;

const full = (): State => {
  let state = initialState;
  for (let i = 0; i < ENTRY_LIMIT; i++) {
    state = reduce(state, { type: 'add', at, calculation: { calculator: 'prueba', expression: `${i} × 7 =`, result: String(i * 7) } });
  }
  return state;
};
const present = () => createPresenter({ lang: 'es', t: (key) => key }, () => 'Prueba');

it('rendimiento: escribir una letra en una hoja llena cuesta menos de 4 ms, guardado incluido', () => {
  let state = full();
  const view = present();
  const { id } = state.sheets[0]!.entries[250]!;
  const times = Array.from({ length: 60 }, (_, i) => {
    const t = performance.now();
    state = reduce(state, { type: 'note', id, text: 'x'.repeat(i) });
    view(state, false);
    JSON.stringify(codec.encode(state));
    return performance.now() - t;
  });
  expect(times.sort((a, b) => a - b)[30]).toBeLessThan(4 * SLACK);
});

it('memoria: añadir y borrar sin parar no retiene nada', () => {
  const heap = () => {
    globalThis.gc!();
    return process.memoryUsage().heapUsed;
  };
  const view = present();
  const cycle = (times: number, state: State): State => {
    for (let i = 0; i < times; i++) {
      state = reduce(state, { type: 'write', at });
      view(state, i % 2 === 0);
      state = reduce(state, { type: 'remove', id: state.sheets[0]!.entries[0]!.id });
      view(state, false);
    }
    return state;
  };
  const state = cycle(200, initialState);
  const before = heap();
  const after = cycle(5000, state);
  expect(heap() - before).toBeLessThan(500_000);
  expect(after.sheets[0]!.entries).toHaveLength(0);
});
