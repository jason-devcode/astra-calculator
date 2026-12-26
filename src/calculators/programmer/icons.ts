import type { Drawing } from '@/ui/drawing';

// Trazos de 24×24. Solo los usa View.astro al compilar: no se descargan como JavaScript.
const bubble = 'M16 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M20 12h3';
const carry = 'M10.5 12.3a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0';
const left = 'M4 5v5h5M4.6 10a8 8 0 1 1-.4 4.5';
const right = 'M20 5v5h-5M19.4 10a8 8 0 1 0 .4 4.5';
const chip = 'M5 6h14v12H5zM9 3v3M15 3v3M9 18v3M15 18v3';

/** Por id de operación. Una función sin icono muestra su `label`. */
export const operationIcons: Readonly<Record<string, Drawing>> = {
  // Puertas lógicas; el círculo a la salida significa «negado».
  and: { d: 'M7 5h5a7 7 0 0 1 0 14H7zM2 9h5M2 15h5M19 12h3' },
  or: { d: 'M5 5c3 4.5 3 9.5 0 14h4c5 0 8.5-3 10-7-1.5-4-5-7-10-7zM2 9h4.7M2 15h4.7M19 12h3' },
  xor: { d: 'M8 5c3 4.5 3 9.5 0 14h3c4.5 0 7.5-3 9-7-1.5-4-4.5-7-9-7zM4.5 5c3 4.5 3 9.5 0 14M1 9h5M1 15h5M20 12h3' },
  not: { d: 'M5 5l11 7-11 7zM1 12h4' + bubble },
  nand: { d: 'M5 5h4a7 7 0 0 1 0 14H5zM1 9h4M1 15h4' + bubble },
  nor: { d: 'M4 5c3 4.5 3 9.5 0 14h3c4.5 0 7.5-3 9-7-1.5-4-4.5-7-9-7zM1 9h4.7M1 15h4.7' + bubble },
  // La barra es el bit de signo, que no se mueve.
  lsh: { d: 'M11 6l-6 6 6 6M19 6l-6 6 6 6' },
  rsh: { d: 'M4 5v14M8 6l6 6-6 6M15 6l6 6-6 6' },
  rshl: { d: 'M5 6l6 6-6 6M13 6l6 6-6 6' },
  // El punto central es el acarreo.
  rol: { d: left },
  ror: { d: right },
  rcl: { d: left + carry },
  rcr: { d: right + carry },
  mod: { d: 'M18 6 6 18M5 7.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M14 16.5a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0' },
};

export const memoryIcons = {
  clear: { d: chip + 'M10 10l4 4M14 10l-4 4' },
  recall: { d: chip + 'M12 15V9M9.5 11.5 12 9l2.5 2.5' },
  add: { d: chip + 'M12 9.5v5M9.5 12h5' },
  subtract: { d: chip + 'M9.5 12h5' },
  store: { d: chip + 'M12 9v6M9.5 12.5 12 15l2.5-2.5' },
} satisfies Record<string, Drawing>;

export const tabIcons = {
  pad: { d: [4, 10, 16].flatMap((y) => [4, 10, 16].map((x) => `M${x} ${y}h4v4h-4z`)).join(''), solid: true },
  bits: { d: 'M7.5 6C5 6 4 8.5 4 12s1 6 3.5 6 3.5-2.5 3.5-6-1-6-3.5-6zM15.5 8.5 19 6v12' },
} satisfies Record<string, Drawing>;

/** Un cuadrado por byte: 1, 2, 4 u 8. */
export function bytesIcon(bytes: number): Drawing {
  const columns = Math.min(bytes, 4);
  const rows = bytes / columns;
  const start = (n: number) => 12 - (n * 5.5 - 1.5) / 2;
  const cells = Array.from({ length: bytes }, (_, i) =>
    `M${start(columns) + (i % columns) * 5.5} ${start(rows) + Math.floor(i / columns) * 5.5}h4v4h-4z`);
  return { d: cells.join(''), solid: true };
}
