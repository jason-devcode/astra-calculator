import type { Codec } from '@/core/persist';
import { STROKES, type Fix, type Page, type Word } from './engine';
import { FIGURES, readFigure } from './figures';
import type { Nib, Stroke } from './ink';
import type { Said } from './said';
import { TYPED_LIMIT } from './typed';

const isStroke = (raw: unknown): raw is Stroke =>
  Array.isArray(raw) && raw.length >= 2 && raw.length % 2 === 0 && raw.length <= 4000 && raw.every((value) => Number.isFinite(value) && Math.abs(value) < 1e5);

/** Grosor de los trazos que salen de una foto. */
export const PHOTO = 4;
/** Lo que se aprieta se guarda en veinteavos: no se nota y ocupa la mitad. */
const STEPS = 20;
/** En negativo, el grosor de un trazo que salió de una foto. */
const encodeNib = (nib: Nib | null): unknown => nib && [nib.photo ? -nib.size : nib.size, ...(nib.force ?? []).map((value) => Math.round(value * STEPS))];
/** null si no cuadra con su trazo: se dibuja como uno corriente. */
function decodeNib(raw: unknown, stroke: Stroke): Nib | null {
  if (!Array.isArray(raw) || !raw.every((value) => Number.isFinite(value) && Math.abs(value) <= 1000)) return null;
  const [size, ...force] = raw as number[];
  if (!(Math.abs(size!) >= 0.05)) return null;
  return {
    size: Math.abs(size!), ...(size! < 0 && { photo: true }),
    ...(force.length === stroke.length / 2 && { force: force.map((value) => Math.min(Math.max(value / STEPS, 0), 1)) }),
  };
}

/** Una corrección solo vale si habla de trazos que existen. */
const isFix = (raw: unknown, count: number): raw is Fix => {
  const { strokes, label } = (raw ?? {}) as Record<string, unknown>;
  return typeof label === 'string' && label.length < 40 && Array.isArray(strokes) && strokes.length > 0 && strokes.every((i) => Number.isInteger(i) && i >= 0 && i < count);
};

const LONGEST = 400;
const isText = (raw: unknown): raw is string[] => Array.isArray(raw) && raw.length <= LONGEST && raw.every((part) => typeof part === 'string' && part.length < 40);
const isSaid = (raw: unknown): raw is Said => {
  const { read, tokens, sure } = (raw ?? {}) as Record<string, unknown>;
  return isText(read) && isText(tokens) && read.length === tokens.length && Array.isArray(sure) && sure.every((i) => Number.isInteger(i) && i >= 0 && i < read.length);
};

/** Lo dicho de una expresión, si habla de trazos que existen. */
function decodeWord(raw: unknown, count: number): Word[] {
  const { strokes, said, typed, printed } = (raw ?? {}) as Record<string, unknown>;
  if (!Array.isArray(strokes) || !strokes.length || !strokes.every((i) => Number.isInteger(i) && i >= 0 && i < count)) return [];
  const word: Word = { strokes, ...(isSaid(said) && { said: { read: said.read, tokens: said.tokens, sure: said.sure } }), ...(typeof typed === 'string' && typed.length <= TYPED_LIMIT && { typed }), ...(printed === true && { printed }) };
  return word.said || word.typed !== undefined || word.printed ? [word] : [];
}

/** Centésimas: ampliada treinta veces, la letra sigue entera. */
const round = (value: number): number => Math.round(value * 100) / 100;

export const pageCodec: Codec<Page> = {
  encode: ({ strokes, nibs, fixes, words, bonds, figures }) => ({
    strokes: strokes.map((stroke) => stroke.map(round)), nibs: nibs.map(encodeNib), ...(fixes.length > 0 && { fixes }), ...(words.length > 0 && { words }), ...(bonds.length > 0 && { bonds }), ...(figures && figures.length > 0 && { figures: figures.map((figure) => ({ ...figure, x: round(figure.x), y: round(figure.y), width: round(figure.width), height: round(figure.height) })) }),
  }),
  decode(raw) {
    const { strokes, fixes, words, bonds, figures, nibs, said, typed, photo } = (raw ?? {}) as Record<string, unknown>;
    if (!Array.isArray(strokes) || strokes.length > STROKES || !strokes.every(isStroke)) return undefined;
    // Las hojas de la 0.1 eran una sola expresión, con sus correcciones sueltas.
    const old = said !== undefined || typed !== undefined ? decodeWord({ strokes: strokes.map((_, i) => i), said, typed }, strokes.length) : [];
    const pens = strokes.map((stroke, i) => (Array.isArray(nibs) && nibs.length === strokes.length ? decodeNib(nibs[i], stroke) : null));
    return {
      strokes, nibs: photo === true ? pens.map((nib) => nib ?? { size: PHOTO, photo: true }) : pens,
      ...(Array.isArray(figures) && figures.length > 0 && { figures: figures.slice(0, FIGURES).flatMap(readFigure) }),
      fixes: (Array.isArray(fixes) ? fixes : []).filter((fix) => isFix(fix, strokes.length)).map(({ strokes: parts, label }: Fix) => ({ strokes: parts, label })),
      words: Array.isArray(words) ? words.flatMap((word) => decodeWord(word, strokes.length)) : old,
      bonds: Array.isArray(bonds) ? bonds.filter((bond) => Array.isArray(bond) && bond.length > 0 && bond.every((i) => Number.isInteger(i) && i >= 0 && i < strokes.length)) : [],
    };
  },
};
