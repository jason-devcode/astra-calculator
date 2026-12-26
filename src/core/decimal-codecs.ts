/** Cómo se guardan la memoria y el historial de una calculadora de decimales. */
import { decimal, exponentOf, MAX_EXPONENT, type Decimal } from './decimal';
import type { DecimalOperation, HistoryEntry, Note } from './decimal-engine';
import { HISTORY_LIMIT } from './flow';
import { listCodec, nullable, tokensCodec, type Codec } from './persist';
import type { Registry } from './registry';

const number: Codec<Decimal> = {
  encode: ({ m, e }) => `${m}e${e}`,
  decode(raw) {
    if (typeof raw !== 'string' || !/^-?\d{1,60}e-?\d{1,5}$/.test(raw)) return undefined;
    const value = decimal(raw);
    return Math.abs(exponentOf(value)) <= MAX_EXPONENT ? value : undefined;
  },
};

/** `readContext` recupera los ajustes con que se aplicó una función, o undefined si no son válidos. */
export function decimalCodecs<C extends object>(
  operations: Registry<DecimalOperation<C>>,
  readContext: (call: Readonly<Record<string, unknown>>) => C | undefined,
) {
  const exists = (id: unknown, binary: boolean): boolean => operations.all().some((op) => op.id === id && (op.arity === 2) === binary);

  const note: Codec<Note<C>> = {
    encode: ({ from, calls }) => ({ from: number.encode(from), calls }),
    decode(raw) {
      const { from, calls } = (raw ?? {}) as Record<string, unknown>;
      const start = number.decode(from);
      if (!start || !Array.isArray(calls)) return undefined;
      const read = calls.map((call) => {
        const context = exists(call?.id, false) ? readContext(call) : undefined;
        return context && { id: call.id as string, ...context };
      });
      return read.includes(undefined) ? undefined : { from: start, calls: read as ({ id: string } & C)[] };
    },
  };

  const tokens = tokensCodec(number, (id) => exists(id, true), note);

  const entry: Codec<HistoryEntry<C>> = {
    encode: ({ tokens: list, value }) => ({ tokens: tokens.encode(list), value: number.encode(value) }),
    decode(raw) {
      const stored = (raw ?? {}) as Record<string, unknown>;
      const list = tokens.decode(stored['tokens']);
      const value = number.decode(stored['value']);
      return list && value ? { tokens: list, value } : undefined;
    },
  };

  return { history: listCodec(entry, HISTORY_LIMIT), memory: nullable(number) };
}
