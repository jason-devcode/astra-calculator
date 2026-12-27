/** Lo ya leído, para no volver a leerlo al abrir la app. Cada lectura va con una huella de sus trazos: si cambian, no vale. */
import type { Stroke } from './ink';
import type { Token } from './vision';

/** Hay que subirlo al cambiar el modelo de imagen: lo que leyó el de antes deja de valer. */
const READER = 1;
/** Cuántas expresiones se recuerdan, y cuántas alternativas de cada símbolo. */
const MOST = 600, CHOICES = 5;

/** Un número de 32 bits a partir de otros (FNV-1a). */
function mix(values: readonly number[], seed: number): number {
  let hash = seed;
  for (const value of values) for (let part = value | 0, i = 0; i < 4; i++, part >>= 8) hash = Math.imul(hash ^ (part & 255), 16_777_619);
  return hash >>> 0;
}
/** La huella de unos trazos, con la precisión con la que se guardan. Da igual en qué orden vengan. */
export function printOf(strokes: readonly Stroke[]): string {
  return [2_166_136_261, 40_389].map((seed) => mix(strokes.map((stroke) => mix(stroke.map((value) => Math.round(value * 100)), seed)).sort((a, b) => a - b), seed).toString(36)).join('-');
}

export interface Memory {
  recall(strokes: readonly Stroke[]): readonly Token[] | undefined;
  /** Se queda solo con estas lecturas. Falso si no ha cambiado nada. */
  keep(read: readonly (readonly [strokes: readonly Stroke[], tokens: readonly Token[]])[]): boolean;
  /** Para guardarla. */
  readonly plain: unknown;
}

const isLabel = (raw: unknown): raw is string => typeof raw === 'string' && raw.length < 40;
/** Una lectura guardada: por cada símbolo, su nombre y sus alternativas con lo probable que es cada una. */
function readTokens(raw: unknown): Token[] | undefined {
  if (!Array.isArray(raw) || !raw.length || raw.length > 400) return undefined;
  const tokens = raw.flatMap((item: unknown): Token[] => {
    const [label, ...rest] = (Array.isArray(item) ? item : []) as unknown[];
    if (!isLabel(label) || rest.length % 2) return [];
    const options = rest.flatMap((name, i) => (i % 2 === 0 && isLabel(name) && Number.isFinite(rest[i + 1]) ? [{ label: name, score: rest[i + 1] as number }] : []));
    return [{ label, options }];
  });
  return tokens.length === raw.length ? tokens : undefined;
}

export function createMemory(raw: unknown): Memory {
  const { reader, read } = (raw ?? {}) as Record<string, unknown>;
  let kept = new Map<string, readonly Token[]>();
  if (reader === READER && typeof read === 'object' && read !== null) for (const [print, value] of Object.entries(read).slice(0, MOST)) { const tokens = readTokens(value); if (tokens) kept.set(print, tokens); }
  return {
    recall: (strokes) => (kept.size ? kept.get(printOf(strokes)) : undefined),
    keep(all) {
      const next = new Map(all.slice(0, MOST).map(([strokes, tokens]) => [printOf(strokes), tokens]));
      const same = next.size === kept.size && [...next].every(([print, tokens]) => kept.get(print) === tokens);
      kept = next;
      return !same;
    },
    get plain() {
      return { reader: READER, read: Object.fromEntries([...kept].map(([print, tokens]) => [print, tokens.map(({ label, options }) => [label, ...options.slice(0, CHOICES).flatMap(({ label: name, score }) => [name, Math.round(score * 1000) / 1000])])])) };
    },
  };
}
