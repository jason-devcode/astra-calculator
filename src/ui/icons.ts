import type { Drawing } from './drawing';

// Trazos de 24×24 comunes. Solo se usan al compilar: no se descargan como JavaScript.
const chip = 'M5 6h14v12H5zM9 3v3M15 3v3M9 18v3M15 18v3';

export const arithmeticIcons = {
  add: { d: 'M12 5v14M5 12h14' },
  sub: { d: 'M5 12h14' },
  mul: { d: 'M6.5 6.5l11 11M17.5 6.5l-11 11' },
  div: { d: 'M5 12h14M11.2 6a.8.8 0 1 0 1.6 0 .8.8 0 1 0-1.6 0M11.2 18a.8.8 0 1 0 1.6 0 .8.8 0 1 0-1.6 0' },
  neg: { d: 'M6.5 4.5v7M3 8h7M16.5 5l-8 14M14.5 17H21' }, // +/−
  mod: { d: 'M18 6 6 18M5 7.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M14 16.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0' },
  equals: { d: 'M5 9h14M5 15h14' },
} satisfies Record<string, Drawing>;

export const memoryIcons = {
  clear: { d: chip + 'M10 10l4 4M14 10l-4 4' },
  recall: { d: chip + 'M12 15V9M9.5 11.5 12 9l2.5 2.5' },
  add: { d: chip + 'M12 9.5v5M9.5 12h5' },
  subtract: { d: chip + 'M9.5 12h5' },
  store: { d: chip + 'M12 9v6M9.5 12.5 12 15l2.5-2.5' },
} satisfies Record<string, Drawing>;
