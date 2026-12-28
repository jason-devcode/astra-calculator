import { expect, it } from 'vitest';
import { initialState, reduce, type State } from '../engine';
import { createPresenter } from '../view-model';
import { i18n, press, start } from './helpers';

const SLACK = process.env['CI'] ? 3 : 1; // las máquinas de GitHub son compartidas y más lentas

const heap = (): number => {
  globalThis.gc!();
  return process.memoryUsage().heapUsed;
};

it('memoria: una sesión larga no retiene estados anteriores', () => {
  const present = createPresenter(i18n('es'));
  let state: State = start();
  const session = (operations: number) => {
    for (let i = 0; i < operations; i++) {
      state = press('123 mul ( 45 add 6 ) =', state);
      present(state);
    }
  };
  session(500); // llena el historial y calienta el JIT
  const before = heap();
  session(5_000);
  expect(heap() - before).toBeLessThan(1_000_000);
}, 30_000); // mide memoria, no tiempo: una máquina lenta no es un fallo

it('memoria: el estado antiguo se puede recolectar', async () => {
  let state: State = press('7 add 8 =', initialState);
  const old = new WeakRef(state);
  state = press('1 add 1 =', state);
  await new Promise((resolve) => setTimeout(resolve)); // WeakRef retiene hasta acabar la tarea
  globalThis.gc!();
  expect(old.deref()).toBeUndefined();
  expect(state.history).toHaveLength(2);
});

it('rendimiento: 20.000 acciones con su vista a menos de 50 µs cada una', () => {
  const present = createPresenter(i18n('es'));
  let state = start(16);
  const t = performance.now();
  for (let i = 0; i < 20_000; i++) {
    state = reduce(state, i % 8 === 7 ? { type: 'operation', id: 'xor' } : i % 200 === 0 ? { type: 'clear' } : { type: 'digit', digit: i % 16 });
    present(state);
  }
  expect(performance.now() - t).toBeLessThan(1000 * SLACK);
});

it('rendimiento: la expresión más larga admitida responde en menos de 16 ms', () => {
  const state = press('1 add '.repeat(240), start());
  const t = performance.now();
  const result = press('1 =', state);
  expect(performance.now() - t).toBeLessThan(16 * SLACK);
  expect(result.value).toBe(241n);
});

it('una expresión sin fin avisa en vez de crecer', () => {
  expect(press('1 add '.repeat(300), start()).error).toBeNull(); // el error se limpia al seguir escribiendo
  let state = start();
  for (let i = 0; i < 300 && !state.error; i++) state = press('1 add', state);
  expect(state.error).toBe('tooLong');
});
