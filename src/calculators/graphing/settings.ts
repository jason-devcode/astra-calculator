import type { Codec } from '@/core/persist';
import { compile } from './formula';
import { ticks } from './window';

/** Cómo se ve la gráfica. */
export interface Settings {
  /** Círculos en raíces, extremos y cortes de la curva elegida. */
  readonly points: boolean;
  readonly grid: boolean;
  readonly axes: boolean;
  readonly numbers: boolean;
  /** Grosor de las curvas, en píxeles. */
  readonly thickness: number;
  readonly nameX: string;
  readonly nameY: string;
  /** Unidad de cada eje, como se escribió: `π`, `π/2`, `100`… Vacía es 1. */
  readonly unitX: string;
  readonly unitY: string;
}
export type Toggle = 'points' | 'grid' | 'axes' | 'numbers';
export type TextSetting = 'nameX' | 'nameY' | 'unitX' | 'unitY';

export const THICKNESS = { min: 1, max: 8 } as const;
export const NAME_LIMIT = 30;

export const defaults: Settings = {
  points: true, grid: true, axes: true, numbers: true, thickness: 2.5, nameX: '', nameY: '', unitX: '', unitY: '',
};

const isThickness = (value: unknown): value is number => typeof value === 'number' && value >= THICKNESS.min && value <= THICKNESS.max;

/** Lo dañado o desconocido vuelve a su valor inicial; el resto se conserva. */
export const settingsCodec: Codec<Settings> = {
  encode: (settings) => settings,
  decode(raw) {
    if (typeof raw !== 'object' || raw === null) return undefined;
    const stored = raw as Record<string, unknown>;
    const entries = Object.entries(defaults).map(([key, initial]) => {
      const value = stored[key];
      const valid = key === 'thickness' ? isThickness(value) : typeof value === typeof initial && (typeof value !== 'string' || value.length <= NAME_LIMIT);
      return [key, valid ? value : initial];
    });
    return Object.fromEntries(entries) as Settings;
  },
};

/** Un número escrito como en cualquier fila —`-2π`, `1/3`—; null si no lo es. */
export function readNumber(text: string): number | null {
  try {
    const { formula, usesX, usesY } = compile(text);
    const value = formula(0, 0);
    return !usesX && !usesY && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/** Tamaño de la unidad de un eje; null si lo escrito no sirve. */
export function readUnit(text: string): number | null {
  if (!text.trim()) return 1;
  const size = readNumber(text);
  return size !== null && size >= 1e-6 && size <= 1e6 ? size : null;
}

/** Marcas de un eje en múltiplos de su unidad. */
export function axisTicks(from: number, to: number, pixel: number, unit: number): { step: number; values: number[] } {
  const { step, values } = ticks(from / unit, to / unit, pixel / unit);
  return { step: step * unit, values: values.map((value) => value * unit) };
}

/** `3π/2` si es una fracción sencilla de π; null si no. */
export function piLabel(value: number): string | null {
  const turns = Math.abs(value) / Math.PI;
  for (const bottom of [1, 2, 3, 4, 5, 6, 8, 10, 12]) {
    const top = Math.round(turns * bottom);
    if (top > 0 && Math.abs(turns * bottom - top) < 1e-9 * top) return `${value < 0 ? '−' : ''}${top === 1 ? '' : top}π${bottom === 1 ? '' : `/${bottom}`}`;
  }
  return null;
}
