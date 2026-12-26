/**
 * Guardar parte del estado entre sesiones. JSON no admite enteros grandes y lo leído puede
 * estar dañado o ser de otra versión: cada `Codec` traduce y, si no reconoce algo, lo descarta.
 */
import type { Dispose, KeyValueStore } from './contracts';
import type { Flow, Token } from './flow';
import type { Store } from './store';

export interface Codec<T> {
  encode(value: T): unknown;
  /** undefined si `raw` no es válido. */
  decode(raw: unknown): T | undefined;
}

export const integerCodec: Codec<bigint> = {
  encode: String,
  decode: (raw) => (typeof raw === 'string' && /^-?\d{1,40}$/.test(raw) ? BigInt(raw) : undefined),
};

export const nullable = <T>(codec: Codec<T>): Codec<T | null> => ({
  encode: (value) => (value === null ? null : codec.encode(value)),
  decode: (raw) => (raw === null ? null : codec.decode(raw)),
});

/** Conserva los elementos sanos, como mucho `limit`. */
export const listCodec = <T>(item: Codec<T>, limit: number): Codec<readonly T[]> => ({
  encode: (list) => list.map(item.encode),
  decode: (raw) => (Array.isArray(raw) ? raw.map(item.decode).filter((value) => value !== undefined).slice(0, limit) : undefined),
});

/** Una expresión como `["(", ["2"], "add", ["3"], ")"]`. Un solo elemento irreconocible la invalida entera. */
export function tokensCodec<T, N = never>(value: Codec<T>, isOperator: (id: string) => boolean, note?: Codec<N>): Codec<readonly Token<T, N>[]> {
  const decodeToken = (raw: unknown): Token<T, N> | undefined => {
    if (raw === '(') return { type: 'open' };
    if (raw === ')') return { type: 'close' };
    if (typeof raw === 'string') return isOperator(raw) ? { type: 'operator', id: raw } : undefined;
    if (!Array.isArray(raw)) return undefined;
    const number = value.decode(raw[0]);
    if (number === undefined) return undefined;
    if (raw.length < 2) return { type: 'number', value: number };
    const decoded = note?.decode(raw[1]);
    return decoded === undefined ? undefined : { type: 'number', value: number, note: decoded };
  };
  return {
    encode: (tokens) => tokens.map((token) => {
      switch (token.type) {
        case 'open': return '(';
        case 'close': return ')';
        case 'operator': return token.id;
        case 'number': return token.note === undefined || !note ? [value.encode(token.value)] : [value.encode(token.value), note.encode(token.note)];
      }
    }),
    decode(raw) {
      if (!Array.isArray(raw)) return undefined;
      const tokens = raw.map(decodeToken);
      return tokens.includes(undefined) ? undefined : (tokens as Token<T, N>[]);
    },
  };
}

const MODES: readonly unknown[] = ['typing', 'result', 'waiting', 'closed'];

/** Si los elementos se siguen como en una cuenta de verdad: evaluar una incoherente rompería el motor. */
function isCoherent(tokens: readonly Token<unknown, unknown>[], mode: unknown): boolean {
  let depth = 0;
  let needsOperand = true;
  for (const { type } of tokens) {
    if (needsOperand !== (type === 'number' || type === 'open')) return false;
    if (type === 'open') depth++;
    if (type === 'close' && --depth < 0) return false;
    needsOperand = type === 'open' || type === 'operator';
  }
  if (mode === 'closed') return tokens.at(-1)?.type === 'close';
  return needsOperand && (mode !== 'waiting' || tokens.length > 0);
}

/** Una cuenta a medias. */
export function flowCodec<T, N = never>(value: Codec<T>, isOperator: (id: string) => boolean, note?: Codec<N>): Codec<Flow<T, N>> {
  const tokens = tokensCodec(value, isOperator, note);
  return {
    encode: (flow) => ({
      value: value.encode(flow.value), tokens: tokens.encode(flow.tokens), mode: flow.mode,
      note: flow.note === undefined || !note ? null : note.encode(flow.note),
      repeat: flow.repeat && { id: flow.repeat.id, rhs: value.encode(flow.repeat.rhs) },
    }),
    decode(raw) {
      const stored = (raw ?? {}) as Record<string, any>;
      const shown = value.decode(stored['value']);
      const list = tokens.decode(stored['tokens']);
      const mode = stored['mode'];
      if (shown === undefined || !list || !MODES.includes(mode) || !isCoherent(list, mode)) return undefined;
      const rhs = stored['repeat'] ? value.decode(stored['repeat'].rhs) : undefined;
      if (stored['repeat'] && (rhs === undefined || !isOperator(stored['repeat'].id))) return undefined;
      return {
        value: shown, tokens: list, mode,
        note: stored['note'] ? note?.decode(stored['note']) : undefined,
        repeat: rhs === undefined ? null : { id: stored['repeat'].id, rhs },
      };
    },
  };
}

type Codecs<S> = { readonly [K in keyof S]?: Codec<S[K]> };

/** Las partes guardadas que se pudieron leer, para mezclarlas con el estado inicial. */
export function restore<S>(storage: KeyValueStore, codecs: Codecs<S>): Partial<S> {
  const state: Partial<S> = {};
  for (const key of Object.keys(codecs) as (keyof S & string)[]) {
    const value = codecs[key]!.decode(storage.get(key));
    if (value !== undefined) state[key] = value;
  }
  return state;
}

/** Guarda cada parte cuando cambia de referencia; escribir cifras no toca el disco. */
export function persist<S>(store: Pick<Store<S, never>, 'state' | 'subscribe'>, storage: KeyValueStore, codecs: Codecs<S>): Dispose {
  let saved = store.state;
  return store.subscribe((state) => {
    for (const key of Object.keys(codecs) as (keyof S & string)[]) {
      if (state[key] !== saved[key]) storage.set(key, codecs[key]!.encode(state[key]));
    }
    saved = state;
  });
}

/** Guarda varias partes juntas en `key` cuando cambia cualquiera de `watched`. */
export function persistPart<S>(
  store: Pick<Store<S, never>, 'state' | 'subscribe'>, storage: KeyValueStore, key: string, watched: readonly (keyof S)[], encode: (state: S) => unknown,
): Dispose {
  let saved = store.state;
  return store.subscribe((state) => {
    if (watched.some((part) => state[part] !== saved[part])) storage.set(key, encode(state));
    saved = state;
  });
}
