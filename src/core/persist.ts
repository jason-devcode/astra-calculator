/**
 * Guardar parte del estado entre sesiones. JSON no admite enteros grandes y lo leído puede
 * estar dañado o ser de otra versión: cada `Codec` traduce y, si no reconoce algo, lo descarta.
 */
import type { Dispose, KeyValueStore } from './contracts';
import type { Token } from './flow';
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
