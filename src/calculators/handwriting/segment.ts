/** Qué trazos forman cada símbolo. */
import { crosses, frameOf, heightOf, joined, middleOf, widthOf, type Frame, type Stroke } from './ink';
import type { Glyph, Option } from './layout';
import type { Model } from './network';
import { isBar } from './symbols';

export interface Seen {
  /** Lo que puede ser un grupo de trazos, de más a menos probable. */
  readonly options: readonly Option[];
  /** Logaritmo de la probabilidad de que juntos no sean un símbolo. */
  readonly apart: number;
}
export type Recognize = (strokes: readonly Stroke[]) => Seen;
/** Un símbolo y los trazos de los que sale, por su posición en el lienzo. */
export interface Found extends Glyph { readonly strokes: readonly number[] }

const MOST = 4;

/** Cuánto pueden distar los centros de dos trazos cruzados del mismo símbolo, respecto a su tamaño. */
const CROSSED = 0.35;

/** Si el segundo trazo completa al primero, como la raya que hace de un − un +. Rozar la raya de una fracción no cuenta. */
function completes(a: Stroke, b: Stroke): boolean {
  const [one, two] = [frameOf([a]), frameOf([b])];
  const [ax, ay] = middleOf(one), [bx, by] = middleOf(two);
  const small = Math.min(Math.max(widthOf(one), heightOf(one)), Math.max(widthOf(two), heightOf(two)));
  return Math.hypot(ax - bx, ay - by) < small * CROSSED && crosses(a, b);
}

/** Orden de escritura, salvo un trazo que completa otro anterior: ese va con él. */
function writingOrder(strokes: readonly Stroke[]): number[] {
  const order: number[] = [];
  strokes.forEach((stroke, i) => {
    const touched = order.findLastIndex((other) => completes(strokes[other]!, stroke));
    order.splice(touched < 0 ? order.length : touched + 1, 0, i);
  });
  return order;
}

/** Cuánto más larga que otro trazo puede ser una raya de su mismo símbolo si no lo toca. */
const LONGER = 4;

/**
 * Si una raya larga y un trazo que no la toca no pueden ser un símbolo: es la raya de una fracción. La red no lo ve,
 * porque al encoger la raya lo demás queda aplastado: una z encima parece un =. Los puntos de un ÷ sí pueden.
 */
function overlong(frames: readonly Frame[]): boolean {
  return frames.some((bar) => {
    const width = widthOf(bar);
    return heightOf(bar) < width * 0.15 && frames.some((other) => {
      const size = Math.max(widthOf(other), heightOf(other));
      return width > size * LONGER && size > width * 0.08 && (other.bottom < bar.top || other.top > bar.bottom);
    });
  });
}

/** Peso de lo que hay al lado frente a lo que se ve. */
const CONTEXT = 0.9;
/** Peso de separar dos trazos que juntos parecen un símbolo: sin ello, un = saldría como dos menos. */
const CUT = 0.5;

interface Step { readonly score: number; readonly found: Omit<Found, 'options'> | null; readonly options: readonly Option[]; readonly choice: number; readonly before: Step | null }

/**
 * Reparte los trazos en grupos seguidos de hasta cuatro y elige qué es cada uno, para que el conjunto sea lo más
 * probable posible: cada dibujo por sí mismo y cada símbolo detrás del anterior (algoritmo de Viterbi).
 */
export function segment(strokes: readonly Stroke[], recognize: Recognize, pairs: Model['pair']): Found[] {
  // Una raya no dice nada de lo que tiene al lado: aún no se sabe si es un menos o una fracción.
  const pair = (before: string | undefined, after: string): number => (isBar(before ?? '') || isBar(after) ? 0 : pairs(before, after));
  const order = writingOrder(strokes);
  const frames = strokes.map((stroke) => frameOf([stroke]));
  /** Las mejores formas de leer los primeros trazos, una por cada último símbolo posible. */
  const best: Step[][] = [[{ score: 0, found: null, options: [], choice: 0, before: null }]];
  for (let end = 1; end <= order.length; end++) {
    const steps: Step[] = [];
    for (let count = 1; count <= Math.min(MOST, end); count++) {
      const group = order.slice(end - count, end);
      if (count > 1 && overlong(group.map((i) => frames[i]!))) break;
      const { options } = recognize(group.map((i) => strokes[i]!));
      const before = order[end - count - 1];
      const cut = before === undefined || overlong([frames[before]!, frames[group[0]!]!]) ? 0 : CUT * recognize([strokes[before]!, strokes[group[0]!]!]).apart;
      const found = { strokes: group, frame: joined(group.map((i) => frames[i]!)) };
      options.forEach(({ label, score }, choice) => {
        let step: Step | undefined;
        for (const before of best[end - count]!) {
          const total = before.score + cut + score + CONTEXT * pair(before.options[before.choice]?.label, label);
          if (!step || total > step.score) step = { score: total, found, options, choice, before };
        }
        steps.push(step!);
      });
    }
    best.push(steps.sort((a, b) => b.score - a.score).slice(0, 12));
  }
  const found: Found[] = [];
  for (let step: Step | null = best.at(-1)![0]!, after: string | undefined; step?.found; step = step.before) {
    const before = step.before!.options[step.before!.choice]?.label;
    const chosen = step.options[step.choice]!;
    // Las demás lecturas, valoradas también con sus dos vecinos.
    const beside = step.options.map(({ label, score }) => ({ label, score: score + CONTEXT * (pair(before, label) + (after === undefined ? 0 : pair(label, after))) }));
    const total = Math.log(beside.reduce((sum, { score }) => sum + Math.exp(score), 0));
    const options = beside.map(({ label, score }) => ({ label, score: score - total })).sort((a, b) => Number(b.label === chosen.label) - Number(a.label === chosen.label) || b.score - a.score);
    found.unshift({ ...step.found, options });
    after = chosen.label;
  }
  return found;
}
