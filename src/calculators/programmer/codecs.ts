import { HISTORY_LIMIT } from '@/core/flow';
import { flowCodec, integerCodec, listCodec, nullable, tokensCodec, type Codec } from '@/core/persist';
import type { Width } from './contracts';
import type { HistoryEntry, State } from './engine';
import { operations } from './operations';

const WIDTHS: readonly unknown[] = [8, 16, 32, 64];
const isBinary = (id: string): boolean => operations.all().some((op) => op.id === id && op.arity === 2);
const tokens = tokensCodec(integerCodec, isBinary);
const fits = (width: Width) => (word: bigint): boolean => word >= 0n && word < 1n << BigInt(width);

const entry: Codec<HistoryEntry> = {
  encode: ({ tokens: list, value, width, signed }) => ({ tokens: tokens.encode(list), value: integerCodec.encode(value), width, signed }),
  decode(raw) {
    const { width, signed, ...rest } = (raw ?? {}) as Record<string, unknown>;
    const list = tokens.decode(rest['tokens']);
    const value = integerCodec.decode(rest['value']);
    if (!list || value === undefined || !WIDTHS.includes(width) || typeof signed !== 'boolean') return undefined;
    const numbers = list.flatMap((token) => (token.type === 'number' ? [token.value] : []));
    return [value, ...numbers].every(fits(width as Width)) ? { tokens: list, value, width: width as Width, signed } : undefined;
  },
};

const flow = flowCodec(integerCodec, isBinary);

/** Cuenta a medias. Va con su ancho: los bits de una palabra no valen para otra. */
export type Session = Pick<State, 'value' | 'tokens' | 'mode' | 'repeat' | 'width' | 'carry' | 'minus' | 'caret'>;
export const SESSION_KEYS = ['value', 'tokens', 'mode', 'repeat', 'width', 'carry', 'minus', 'caret'] as const satisfies readonly (keyof Session)[];

export const session: Codec<Session> = {
  encode: ({ width, carry, minus, caret, ...rest }) => ({ ...(flow.encode(rest) as object), width, carry, minus, caret }),
  decode(raw) {
    const { width, carry, minus, caret } = (raw ?? {}) as Record<string, unknown>;
    const read = flow.decode(raw);
    if (!read || !WIDTHS.includes(width)) return undefined;
    const numbers = read.tokens.flatMap((token) => (token.type === 'number' ? [token.value] : []));
    if (![read.value, ...numbers, read.repeat?.rhs ?? 0n].every(fits(width as Width))) return undefined;
    return { ...read, width: width as Width, carry: carry === true, minus: minus === true, caret: Number.isInteger(caret) ? (caret as number) : 0 };
  },
};

/** Lo que se conserva entre sesiones, además de las preferencias. */
export const codecs = { history: listCodec(entry, HISTORY_LIMIT), memory: nullable(integerCodec) };
