import { expect, it } from 'vitest';
import type { DecimalAction } from '@/core/decimal-engine';
import { createDecimalPresenter } from '@/ui/decimal-presenter';
import { initialState, reduce, type State } from '../engine';
import { operations } from '../operations';

const SLACK = process.env['CI'] ? 3 : 1; // las máquinas de GitHub son compartidas y más lentas

const digit = (n: number): DecimalAction => ({ type: 'digit', digit: n });
const operation = (id: string): DecimalAction => ({ type: 'operation', id });
/** 7 × 3 + 10 % = */
const sum = [digit(7), operation('mul'), digit(3), operation('add'), digit(1), digit(0), operation('percent'), { type: 'equals' }] satisfies DecimalAction[];

function session(times: number, from: State): State {
  const present = createDecimalPresenter(operations, { lang: 'es', t: (key) => ({ thousands: '.', point: ',' })[key] ?? key });
  let state = from;
  for (let i = 0; i < times; i++) {
    for (const action of sum) {
      state = reduce(state, action);
      present(state);
    }
  }
  return state;
}

it('rendimiento: cada pulsación con su vista cuesta menos de 0,1 ms', () => {
  const state = session(100, initialState); // calienta el JIT
  const t = performance.now();
  session(1000, state);
  expect((performance.now() - t) / (1000 * sum.length)).toBeLessThan(0.1 * SLACK);
});

it('memoria: una sesión larga no retiene estados anteriores', () => {
  const heap = () => {
    globalThis.gc!();
    return process.memoryUsage().heapUsed;
  };
  const state = session(200, initialState); // llena el historial
  const before = heap();
  const after = session(3000, state);
  expect(heap() - before).toBeLessThan(1_000_000);
  expect(after.history).toHaveLength(50);
});
