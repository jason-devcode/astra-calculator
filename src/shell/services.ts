import type { I18n, KeyValueStore, Services, Sheets } from '@/core/contracts';

/** localStorage con espacio de nombres. Guardar es opcional: si falla, la app sigue. */
export function createStorage(namespace: string): KeyValueStore {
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
        return true;
      } catch {
        return false; // cuota agotada o almacenamiento bloqueado
      }
    },
  };
}

export const createServices = (id: string, i18n: I18n, sheets: Sheets): Services => ({
  i18n,
  sheets,
  storage: createStorage(id),
  graphics: {
    // Se descarga solo cuando una calculadora dibuja.
    scene: async (...args) => (await import('@/render/scene')).createScene(...args),
  },
});
