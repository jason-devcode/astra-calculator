/** Una fórmula leída, venga del lector que venga: la pantalla no distingue. */
import type { Box } from '@/ui/math';
import type { Fix } from './engine';
import { boxOf as boxOfRow, latexOf as latexOfRow } from './latex';
import type { Glyph, Option } from './layout';
import type { StrokeReading } from './reader';
import { carry, say, type Said } from './said';
import type { Found } from './segment';
import { isSymbol } from './symbols';
import { boxOf, latexOf } from './tex';
import { tokensOf } from './typed';
import type { Token } from './vision';

/** Con los trazos numerados dentro de su expresión. */
export type Correction = { readonly said: Said } | { readonly fix: Fix };
export interface Reading {
  /** null si no hay nada. */
  readonly box: Box | null;
  readonly latex: string;
  /** Lo que puede ser el símbolo que la fórmula dibujada llama `at`. */
  options(at: number): readonly Option[];
  /** Qué queda corregido si el usuario dice que ese símbolo es otro. */
  fix(at: number, label: string): Correction | null;
}

export const blank: Reading = { box: null, latex: '', options: () => [], fix: () => null };

/** Símbolo a símbolo: cada uno sale de sus trazos. */
export function fromStrokes({ row, glyphs }: StrokeReading): Reading {
  if (!row.length) return blank;
  return {
    box: boxOfRow(row, (glyph: Glyph) => glyphs.indexOf(glyph as Found)), latex: latexOfRow(row),
    options: (at) => glyphs[at]!.options,
    fix: (at, label) => ({ fix: { strokes: glyphs[at]!.strokes, label } }),
  };
}

/** Lo dicho por el usuario va primero y es seguro. */
const settled = (label: string, options: readonly Option[]): Option[] => [{ label, score: 0 }, ...options.filter((option) => option.label !== label)];

const letter = /^\\math(?:bb|cal)\{(.)\}$/;

/** La fórmula entera de una mirada, con las correcciones anteriores en su sitio. */
export function fromImage(tokens: readonly Token[], before: Said | undefined): Reading {
  if (!tokens.length) return blank;
  const said = carry(before, tokens.map(({ label }) => label));
  return {
    box: boxOf(said.tokens), latex: latexOf(said.tokens),
    options: (at) => (said.sure.includes(at) ? settled(said.tokens[at]!, tokens[at]!.options) : tokens[at]!.options).filter(({ label }) => isSymbol(label)),
    fix: (at, label) => ({ said: say(said, at, letter.exec(label)?.[1] ?? label) }),
  };
}

/** Lo escrito a mano se da por bueno: se copia tal cual y no hay nada que corregir tocando. */
export function fromText(text: string): Reading {
  const tokens = tokensOf(text);
  if (!tokens.length) return blank;
  return { box: boxOf(tokens), latex: text.trim(), options: (at) => [{ label: tokens[at]!, score: 0 }], fix: () => null };
}
