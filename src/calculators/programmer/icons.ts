import type { Drawing } from '@/ui/drawing';

// Trazos de 24×24. Solo los usa View.astro al compilar: no se descargan como JavaScript.
const bubble = 'M16 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M20 12h3';
const carry = 'M10.5 12.3a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0';
const left = 'M4 5v5h5M4.6 10a8 8 0 1 1-.4 4.5';
const right = 'M20 5v5h-5M19.4 10a8 8 0 1 0 .4 4.5';

/** Por id de operación. Una función sin icono muestra su `label`. */
export const operationIcons: Readonly<Record<string, Drawing>> = {
  // Puertas lógicas; el círculo a la salida significa «negado».
  and: { d: 'M7 5h5a7 7 0 0 1 0 14H7zM2 9h5M2 15h5M19 12h3' },
  or: { d: 'M5 5c3 4.5 3 9.5 0 14h4c5 0 8.5-3 10-7-1.5-4-5-7-10-7zM2 9h4.7M2 15h4.7M19 12h3' },
  xor: { d: 'M8 5c3 4.5 3 9.5 0 14h3c4.5 0 7.5-3 9-7-1.5-4-4.5-7-9-7zM4.5 5c3 4.5 3 9.5 0 14M1 9h5M1 15h5M20 12h3' },
  not: { d: 'M5 5l11 7-11 7zM1 12h4' + bubble },
  nand: { d: 'M5 5h4a7 7 0 0 1 0 14H5zM1 9h4M1 15h4' + bubble },
  nor: { d: 'M4 5c3 4.5 3 9.5 0 14h3c4.5 0 7.5-3 9-7-1.5-4-4.5-7-9-7zM1 9h4.7M1 15h4.7' + bubble },
  lsh: { d: 'M11 6l-6 6 6 6M19 6l-6 6 6 6' },
  rsh: { d: 'M5 6l6 6-6 6M13 6l6 6-6 6' },
  // El punto central es el acarreo.
  rol: { d: left },
  ror: { d: right },
  rcl: { d: left + carry },
  rcr: { d: right + carry },
};

/** Con signo y sin signo. */
export const signIcons = {
  signed: { d: 'M12 4v10M7 9h10M7 19h10' },
  unsigned: { d: 'M12 5v14M5 12h14' },
} satisfies Record<string, Drawing>;

export const tabIcons = {
  // Calculadora: pantalla y teclas.
  pad: { d: 'M6 2.5h12a1.5 1.5 0 0 1 1.5 1.5v16a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 20V4A1.5 1.5 0 0 1 6 2.5zM8 6.5h8M8 12h.01M12 12h.01M16 12h.01M8 17h.01M12 17h.01M16 17h.01' },
  bits: { d: 'M7 3.5c-3 0-4.5 3.5-4.5 8.5s1.5 8.5 4.5 8.5 4.5-3.5 4.5-8.5S10 3.5 7 3.5zM15.5 7.5l4.5-4v17' },
} satisfies Record<string, Drawing>;
