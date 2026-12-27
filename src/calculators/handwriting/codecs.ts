import type { Codec } from '@/core/persist';
import { STROKES, type Fix, type Page } from './engine';
import type { Stroke } from './ink';

const isStroke = (raw: unknown): raw is Stroke =>
  Array.isArray(raw) && raw.length >= 2 && raw.length % 2 === 0 && raw.length <= 4000 && raw.every((value) => Number.isFinite(value) && Math.abs(value) < 1e5);

/** Una corrección solo vale si habla de trazos que existen. */
const isFix = (raw: unknown, count: number): raw is Fix => {
  const { strokes, label } = (raw ?? {}) as Record<string, unknown>;
  return typeof label === 'string' && label.length < 40 && Array.isArray(strokes) && strokes.length > 0 && strokes.every((i) => Number.isInteger(i) && i >= 0 && i < count);
};

export const pageCodec: Codec<Page> = {
  encode: ({ strokes, fixes }) => ({ strokes: strokes.map((stroke) => stroke.map((value) => Math.round(value * 10) / 10)), fixes }),
  decode(raw) {
    const { strokes, fixes } = (raw ?? {}) as Record<string, unknown>;
    if (!Array.isArray(strokes) || strokes.length > STROKES || !strokes.every(isStroke) || !Array.isArray(fixes)) return undefined;
    return { strokes, fixes: fixes.filter((fix) => isFix(fix, strokes.length)).map(({ strokes: parts, label }: Fix) => ({ strokes: parts, label })) };
  },
};
