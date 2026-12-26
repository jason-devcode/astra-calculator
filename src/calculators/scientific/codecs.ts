import { decimal, exponentOf, MAX_EXPONENT, type Decimal } from '@/core/decimal';
import type { HistoryEntry, Note } from '@/core/decimal-engine';
import { HISTORY_LIMIT } from '@/core/flow';
import { listCodec, nullable, tokensCodec, type Codec } from '@/core/persist';
import type { Angle, Context } from './contracts';
import { operations } from './operations';

const ANGLES: readonly unknown[] = ['deg', 'rad', 'grad'];
const exists = (id: unknown, binary: boolean): boolean => operations.all().some((op) => op.id === id && (op.arity === 2) === binary);

const number: Codec<Decimal> = {
  encode: ({ m, e }) => `${m}e${e}`,
  decode(raw) {
    if (typeof raw !== 'string' || !/^-?\d{1,60}e-?\d{1,5}$/.test(raw)) return undefined;
    const value = decimal(raw);
    return Math.abs(exponentOf(value)) <= MAX_EXPONENT ? value : undefined;
  },
};

const note: Codec<Note<Context>> = {
  encode: ({ from, calls }) => ({ from: number.encode(from), calls }),
  decode(raw) {
    const { from, calls } = (raw ?? {}) as Record<string, unknown>;
    const start = number.decode(from);
    if (!start || !Array.isArray(calls)) return undefined;
    const valid = calls.every((call) => exists(call?.id, false) && ANGLES.includes(call?.angle));
    return valid ? { from: start, calls: calls.map(({ id, angle }) => ({ id: id as string, angle: angle as Angle })) } : undefined;
  },
};

const tokens = tokensCodec(number, (id) => exists(id, true), note);

const entry: Codec<HistoryEntry<Context>> = {
  encode: ({ tokens: list, value }) => ({ tokens: tokens.encode(list), value: number.encode(value) }),
  decode(raw) {
    const stored = (raw ?? {}) as Record<string, unknown>;
    const list = tokens.decode(stored['tokens']);
    const value = number.decode(stored['value']);
    return list && value ? { tokens: list, value } : undefined;
  },
};

/** Lo que se conserva entre sesiones, además de las preferencias. */
export const codecs = { history: listCodec(entry, HISTORY_LIMIT), memory: nullable(number) };
