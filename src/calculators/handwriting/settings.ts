/** Cómo dejó el usuario la cámara y la imagen. Se guarda en la app. */
import type { Codec } from '@/core/persist';
import { middleBox, type Box } from './focus';
import { plainTone, type Tone } from './tone';

export interface Settings {
  readonly mode: 'live' | 'photo';
  /** Si solo se lee lo que hay en el recuadro. */
  readonly boxed: boolean;
  readonly box: Box;
  readonly tone: Tone;
  readonly exposure: number;
}
export const initialSettings: Settings = { mode: 'live', boxed: true, box: middleBox, tone: plainTone, exposure: 0 };

const between = (raw: unknown, from: number, to: number): raw is number => Number.isFinite(raw) && (raw as number) >= from && (raw as number) <= to;

/** Lo que no se reconoce vuelve a su valor inicial, sin perder lo demás. */
export const settingsCodec: Codec<Settings> = {
  encode: (settings) => settings,
  decode(raw) {
    if (typeof raw !== 'object' || raw === null) return undefined;
    const { mode, boxed, box, tone, exposure } = raw as Record<string, unknown>;
    const { x, y, width, height } = (box ?? {}) as Record<string, unknown>, { bright, contrast } = (tone ?? {}) as Record<string, unknown>;
    const fits = between(x, 0, 1) && between(y, 0, 1) && between(width, 0.1, 1.001 - x) && between(height, 0.1, 1.001 - y);
    return {
      mode: mode === 'photo' ? 'photo' : 'live', boxed: boxed !== false,
      box: fits ? { x, y, width, height } as Box : middleBox,
      tone: between(bright, 0.5, 2.5) && between(contrast, 0.5, 2.5) ? { bright, contrast } : plainTone,
      exposure: between(exposure, -100, 100) ? exposure : 0,
    };
  },
};
