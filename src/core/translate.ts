import type { Dictionary } from './contracts';

/** Busca un texto y rellena sus huecos `{nombre}`. Si falta, devuelve la clave: se ve, pero no rompe. */
export function translate(words: Dictionary | undefined, key: string, params: Readonly<Record<string, string | number>> = {}): string {
  return (words?.[key] ?? key).replace(/\{(\w+)\}/g, (hole, name: string) => String(params[name] ?? hole));
}
