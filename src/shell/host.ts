import type { Dispose, Mount, Services } from '@/core/contracts';

export interface Slot {
  readonly root: HTMLElement;
  load(): Promise<Mount>;
}

/** Mantiene montada una sola calculadora; al cambiar libera la anterior. */
export function createHost(slots: ReadonlyMap<string, Slot>, servicesFor: (id: string) => Services) {
  let current: string | null = null;
  let dispose: Dispose = () => {};

  return {
    get current() {
      return current;
    },
    async open(id: string): Promise<void> {
      const slot = slots.get(id);
      if (!slot || id === current) return;
      current = id;
      dispose();
      dispose = () => {};
      for (const [other, { root }] of slots) root.hidden = other !== id;
      const mount = await slot.load();
      if (current === id) dispose = mount(slot.root, servicesFor(id)); // pudo cambiar mientras cargaba
    },
  };
}
