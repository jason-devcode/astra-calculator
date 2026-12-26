import { HISTORY_LIMIT } from '@/core/flow';
import { integerCodec, listCodec, nullable, tokensCodec, type Codec } from '@/core/persist';
import type { Width } from './contracts';
import type { HistoryEntry } from './engine';
import { operations } from './operations';

const WIDTHS: readonly unknown[] = [8, 16, 32, 64];
const tokens = tokensCodec(integerCodec, (id) => operations.all().some((op) => op.id === id && op.arity === 2));

const entry: Codec<HistoryEntry> = {
  encode: ({ tokens: list, value, width, signed }) => ({ tokens: tokens.encode(list), value: integerCodec.encode(value), width, signed }),
  decode(raw) {
    const { width, signed, ...rest } = (raw ?? {}) as Record<string, unknown>;
    const list = tokens.decode(rest['tokens']);
    const value = integerCodec.decode(rest['value']);
    if (!list || value === undefined || !WIDTHS.includes(width) || typeof signed !== 'boolean') return undefined;
    const fits = (word: bigint) => word >= 0n && word < 1n << BigInt(width as Width);
    const numbers = list.flatMap((token) => (token.type === 'number' ? [token.value] : []));
    return [value, ...numbers].every(fits) ? { tokens: list, value, width: width as Width, signed } : undefined;
  },
};

/** Lo que se conserva entre sesiones, además de las preferencias. */
export const codecs = { history: listCodec(entry, HISTORY_LIMIT), memory: nullable(integerCodec) };
