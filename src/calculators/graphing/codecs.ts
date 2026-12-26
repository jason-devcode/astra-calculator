import type { restore } from '@/core/persist';
import type { Slot } from './document';
import { SLOTS, TEXT_LIMIT, type State } from './engine';
import { settingsCodec } from './settings';

type Codecs = NonNullable<Parameters<typeof restore<State>>[1]>;

const readSlot = (raw: unknown): Slot | null | undefined => {
  if (raw === null) return null;
  const { text, visible } = (raw ?? {}) as Record<string, unknown>;
  return typeof text === 'string' && text.length <= TEXT_LIMIT && typeof visible === 'boolean' ? { text, visible } : undefined;
};

export const codecs: Codecs = {
  settings: settingsCodec,
  slots: {
    encode: (slots) => slots,
    decode(raw) {
      if (!Array.isArray(raw) || raw.length !== SLOTS) return undefined;
      const slots = raw.map(readSlot);
      return slots.includes(undefined) || !slots.some(Boolean) ? undefined : (slots as (Slot | null)[]);
    },
  },
  window: {
    encode: (window) => window,
    decode(raw) {
      const { x, y, ux, uy } = (raw ?? {}) as Record<string, unknown>;
      const near = (value: unknown): value is number => typeof value === 'number' && Math.abs(value) <= 1e12;
      const scale = (value: unknown): value is number => typeof value === 'number' && value >= 1e-10 && value <= 1e10;
      return near(x) && near(y) && scale(ux) && scale(uy) ? { x, y, ux, uy } : undefined;
    },
  },
};
