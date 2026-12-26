/** Cómo se guardan la memoria y el historial de una calculadora de decimales. */
import { decimal, exponentOf, MAX_EXPONENT, type Decimal } from './decimal';
import type { DecimalOperation, DecimalState, HistoryEntry, Note } from './decimal-engine';
import { caretLimit, isEntry } from './entry';
import { HISTORY_LIMIT, type Flow } from './flow';
import { flowCodec, listCodec, nullable, tokensCodec, type Codec } from './persist';
import type { Registry } from './registry';

const number: Codec<Decimal> = {
  encode: ({ m, e }) => `${m}e${e}`,
  decode(raw) {
    if (typeof raw !== 'string' || !/^-?\d{1,60}e-?\d{1,5}$/.test(raw)) return undefined;
    const value = decimal(raw);
    return Math.abs(exponentOf(value)) <= MAX_EXPONENT ? value : undefined;
  },
};

type Session<C extends object> = Flow<Decimal, Note<C>> & Pick<DecimalState<C>, 'entry' | 'caret'>;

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

  const flow = flowCodec(number, (id) => exists(id, true), note);

  /** La cuenta a medias, con lo que se estaba escribiendo y el cursor. */
  const session: Codec<Session<C>> = {
    encode: (state) => ({ ...(flow.encode(state) as object), entry: state.entry, caret: state.caret }),
    decode(raw) {
      const { entry: text, caret } = (raw ?? {}) as Record<string, unknown>;
      const read = flow.decode(raw);
      if (!read || (read.mode === 'typing') !== isEntry(text)) return undefined;
      const limit = isEntry(text) ? caretLimit(text) : 0;
      return { ...read, entry: isEntry(text) ? text : null, caret: Number.isInteger(caret) ? Math.max(0, Math.min(caret as number, limit)) : 0 };
    },
  };

  return { session, history: listCodec(entry, HISTORY_LIMIT), memory: nullable(number) };
}
