import type { KeyValueStore, Services } from '@/core/contracts';

/** localStorage con espacio de nombres. Guardar es opcional: si falla, la app sigue. */
function createStorage(namespace: string): KeyValueStore {
  const path = (key: string) => `astra.${namespace}.${key}`;
  return {
    get(key) {
      try {
        return JSON.parse(localStorage.getItem(path(key)) ?? 'null');
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(path(key), JSON.stringify(value));
      } catch {
        // Cuota agotada o almacenamiento bloqueado.
      }
    },
  };
}

export const servicesFor = (id: string): Services => ({
  storage: createStorage(id),
  graphics: {
    // Se descarga solo cuando una calculadora dibuja.
    scene: async (...args) => (await import('@/render/scene')).createScene(...args),
  },
});
