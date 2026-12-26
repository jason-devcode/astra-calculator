import { expect, it } from 'vitest';
import type { Mount, Services } from '@/core/contracts';
import { createHost, type Slot } from './host';

function setup() {
  const log: string[] = [];
  const root = () => ({ hidden: true }) as HTMLElement;
  const releases = new Map<string, () => void>();
  const slot = (id: string): Slot => ({
    root: root(),
    load: () => new Promise<Mount>((resolve) => releases.set(id, () => resolve(() => {
      log.push(`+${id}`);
      return () => log.push(`-${id}`);
    }))),
  });
  const slots = new Map([['a', slot('a')], ['b', slot('b')]]);
  return { log, slots, release: (id: string) => releases.get(id)!(), host: createHost(slots, () => ({}) as Services) };
}

it('libera la calculadora anterior antes de montar la siguiente', async () => {
  const { host, log, slots, release } = setup();
  const a = host.open('a');
  release('a');
  await a;
  const b = host.open('b');
  release('b');
  await b;
  expect(log).toEqual(['+a', '-a', '+b']);
  expect([...slots.values()].map((s) => s.root.hidden)).toEqual([true, false]);
});

it('si se cambia mientras carga, solo monta la última', async () => {
  const { host, log, release } = setup();
  const a = host.open('a');
  const b = host.open('b');
  release('b');
  await b;
  release('a');
  await a;
  expect(log).toEqual(['+b']);
});

it('ignora ids desconocidos', async () => {
  const { host } = setup();
  await host.open('nada');
  expect(host.current).toBeNull();
});
