import { expect, it } from 'vitest';
import { decimal } from '@/core/decimal';
import type { State } from '../engine';
import * as math from '../math';
import { createPresenter } from '../view-model';
import { functions } from './functions';
import { i18n, press, start } from './helpers';

const SLACK = process.env['CI'] ? 3 : 1; // las máquinas de GitHub son compartidas y más lentas

it('rendimiento: ninguna función tarda más de un fotograma', () => {
  const x = decimal('0.7391');
  for (const [name, f] of Object.entries(functions)) {
    f([name === 'acosh' ? decimal('1.7') : x, x], 'rad'); // calienta y guarda las constantes
    const t = performance.now();
    f([name === 'acosh' ? decimal('1.8') : x, x], 'rad');
    expect(performance.now() - t, name).toBeLessThan(16 * SLACK);
  }
  const t = performance.now();
  math.factorial(decimal('3248'));
  expect(performance.now() - t).toBeLessThan(100 * SLACK);
});

it('memoria: una sesión larga no retiene estados anteriores', () => {
  const present = createPresenter(i18n('es'));
  let state: State = start();
  const session = (operations: number) => {
    for (let i = 0; i < operations; i++) {
      state = press('30 sin add 2 sqrt =', state);
      present(state);
    }
  };
  const heap = () => {
    globalThis.gc!();
    return process.memoryUsage().heapUsed;
  };
  session(200); // llena el historial y calienta el JIT
  const before = heap();
  session(1000);
  expect(heap() - before).toBeLessThan(1_000_000);
});
