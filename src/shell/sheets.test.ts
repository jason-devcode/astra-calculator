import { expect, it, vi } from 'vitest';
import { createSheetsBridge } from './sheets';

const setup = () => {
  const add = vi.fn();
  const go = vi.fn();
  return { add, go, bridge: createSheetsBridge(add, go) };
};

it('cada calculadora guarda a su nombre', () => {
  const { add, bridge } = setup();
  bridge.scope('uno').add({ expression: 'x', result: '1' });
  expect(add).toHaveBeenCalledWith('uno', { expression: 'x', result: '1' });
});

it('lo guardado vuelve a quien lo guardó, esté abierta o haya que abrirla', () => {
  const { go, bridge } = setup();
  const one = vi.fn(), two = vi.fn();
  const close = bridge.scope('uno').onOpen(one);
  const replace = () => true;
  bridge.open('uno', { a: 1 }, replace);
  expect(one.mock.calls).toEqual([[{ a: 1 }, replace]]);
  expect(go).not.toHaveBeenCalled();
  close();
  bridge.open('dos', 2, replace);
  expect(go).toHaveBeenCalledWith('dos');
  bridge.scope('uno').onOpen(one); // otra que se monte entretanto no lo recibe
  bridge.scope('dos').onOpen(two);
  expect(two.mock.calls).toEqual([[2, replace]]);
  expect(one).toHaveBeenCalledTimes(1);
  bridge.scope('dos').onOpen(two); // y se entrega una sola vez
  expect(two).toHaveBeenCalledTimes(1);
});
