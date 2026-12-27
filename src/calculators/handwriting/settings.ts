/** Cómo dejó el usuario la cámara y la imagen. Se guarda en la app. */
import type { Codec } from '@/core/persist';
import { middleBox, type Box } from './focus';
import { activeOf, plainTone, readTone, type Tone } from './tone';

export interface Settings {
  readonly mode: 'live' | 'photo';
  /** Si solo se lee lo que hay en el recuadro. */
  readonly boxed: boolean;
  readonly box: Box;
  readonly tone: Tone;
  /** Si los filtros se eligen solos al mirar cada imagen. */
  readonly auto: boolean;
  readonly exposure: number;
}
export const initialSettings: Settings = { mode: 'live', boxed: true, box: middleBox, tone: plainTone, auto: true, exposure: 0 };

const between = (raw: unknown, from: number, to: number): raw is number => Number.isFinite(raw) && (raw as number) >= from && (raw as number) <= to;

/** Lo que no se reconoce vuelve a su valor inicial, sin perder lo demás. */
export const settingsCodec: Codec<Settings> = {
  encode: (settings) => settings,
  decode(raw) {
    if (typeof raw !== 'object' || raw === null) return undefined;
    const { mode, boxed, box, tone: given, auto, exposure } = raw as Record<string, unknown>;
    const { x, y, width, height } = (box ?? {}) as Record<string, unknown>, tone = readTone(given);
    const fits = between(x, 0, 1) && between(y, 0, 1) && between(width, 0.1, 1.001 - x) && between(height, 0.1, 1.001 - y);
    return {
      mode: mode === 'photo' ? 'photo' : 'live', boxed: boxed !== false,
      box: fits ? { x, y, width, height } as Box : middleBox,
      // Quien ya tenía la imagen a su gusto la conserva.
      tone, auto: typeof auto === 'boolean' ? auto : activeOf(tone).length === 0,
      exposure: between(exposure, -100, 100) ? exposure : 0,
    };
  },
};
