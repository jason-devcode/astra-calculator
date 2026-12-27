/** Lo escrito y lo corregido. No sabe de pantallas ni de redes. */
import { frameOf, heightOf, keysOf, scratched, widthOf, type Nib, type Stroke } from './ink';
import { FIGURES, type Figure } from './figures';
import type { Said } from './said';
import { tidy } from './tidy';
import { TYPED_LIMIT } from './typed';

/** «Estos trazos son este símbolo», dicho por el usuario. */
export interface Fix { readonly strokes: readonly number[]; readonly label: string }
/** Lo que el usuario dijo de una expresión, y qué trazos la formaban. */
export interface Word {
  readonly strokes: readonly number[];
  /** Correcciones sobre la fórmula leída. */
  readonly said?: Said;
  /** LaTeX escrito a mano: vale más que lo leído mientras la formen los mismos trazos. */
  readonly typed?: string;
  /** Se ve en LaTeX en lugar de la letra, que sigue guardada. */
  readonly printed?: true;
}
export interface Page {
  readonly strokes: readonly Stroke[];
  /** Uno por trazo; null en los que no se escribieron aquí. */
  readonly nibs: readonly (Nib | null)[];
  readonly fixes: readonly Fix[];
  readonly words: readonly Word[];
  /** Trazos que el usuario ha dicho que son una expresión, estén donde estén. */
  readonly bonds: readonly (readonly number[])[];
  /** Texto y figuras. Van aparte de los trazos: no se leen. */
  readonly figures?: readonly Figure[];
}
export interface State {
  readonly page: Page;
  /** Páginas anteriores, para deshacer. No se guardan entre sesiones. */
  readonly past: readonly Page[];
  /** Lo deshecho, para rehacer: lo último, al final. */
  readonly next: readonly Page[];
}
export type Action =
  | { readonly type: 'draw'; readonly stroke: Stroke; readonly nib?: Nib; /** Con el trazo inteligente. */ readonly neat?: boolean; /** Lo que mide en el papel un píxel de la pantalla. */ readonly pixel?: number }
  | { readonly type: 'erase'; readonly gone: readonly number[]; /** También estas figuras. */ readonly figures?: readonly Figure[] }
  | { readonly type: 'figure'; readonly figure: Figure; /** En lugar de esta. */ readonly instead?: Figure }
  /** Añade a la hoja lo de otra: una foto, una nota. */
  | { readonly type: 'add'; readonly page: Page }
  /** Pone unos trazos en otro sitio. Con `quiet` no es un paso al deshacer: va con lo que se acaba de escribir. */
  | { readonly type: 'move'; readonly strokes: readonly number[]; readonly to: readonly Stroke[]; readonly quiet?: true; /** Cuánto engordan. */ readonly grows?: number; /** Los trazos de la expresión que se está ajustando: sigue siendo una, y se lee de nuevo. */ readonly together?: readonly number[]; /** Figuras que se mueven con ellos, y cómo quedan. */ readonly figures?: ReadonlyMap<Figure, Figure> }
  /** Esos trazos son una expresión, y lo que quedaba con ellos, otra u otras. */
  | { readonly type: 'bond'; readonly strokes: readonly number[]; readonly rest: readonly (readonly number[])[] }
  /** Enseña una expresión en LaTeX, o la devuelve a la letra. Lo que quedaba con ella pasa a ser otra. */
  | { readonly type: 'print'; readonly strokes: readonly number[]; readonly rest: readonly (readonly number[])[]; readonly on: boolean }
  | { readonly type: 'fix'; readonly fix: Fix }
  | { readonly type: 'say'; readonly strokes: readonly number[]; readonly said: Said }
  | { readonly type: 'type'; readonly strokes: readonly number[]; readonly text: string }
  | { readonly type: 'undo' | 'redo' | 'clear' };

export const STROKES = 2000;
const UNDO = 100;
/** Desvío, en píxeles de la pantalla, que nadie nota y ahorra casi todos los puntos. */
const SMOOTH = 0.2;

export const emptyPage: Page = { strokes: [], nibs: [], fixes: [], words: [], bonds: [] };
export const initialState: State = { page: emptyPage, past: [], next: [] };

export const same = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((value) => b.includes(value));

/** Solo esos trazos, con lo que se sabe de ellos. */
export function pick({ strokes, nibs, fixes, words, bonds }: Page, kept: readonly number[]): Page {
  const place = new Map(kept.map((old, now) => [old, now])), all = (list: readonly number[]): boolean => list.every((i) => place.has(i));
  const move = (list: readonly number[]): number[] => list.flatMap((i) => place.get(i) ?? []);
  return {
    strokes: kept.map((i) => strokes[i]!), nibs: kept.map((i) => nibs[i] ?? null),
    fixes: fixes.filter((fix) => all(fix.strokes)).map((fix) => ({ ...fix, strokes: move(fix.strokes) })),
    // Sin alguno de sus trazos, lo escrito a mano ya no es exacto; lo corregido se vuelve a colocar al leer.
    words: words.flatMap(({ strokes: old, said, typed, printed }): Word[] => {
      const left = move(old), whole = left.length === old.length;
      return left.length && (said || (whole && (typed !== undefined || printed))) ? [{ strokes: left, ...(said && { said }), ...(whole && typed !== undefined && { typed }), ...(whole && printed && { printed }) }] : [];
    }),
    bonds: bonds.map(move).filter((bond) => bond.length > 0),
  };
}
const without = (page: Page, gone: readonly number[]): Page => { const out = new Set(gone); return { ...pick(page, page.strokes.flatMap((_, i) => (out.has(i) ? [] : [i]))), ...(page.figures && { figures: page.figures }) }; };

/** Lo dicho de una expresión: si la forman los mismos trazos, todo; si han cambiado, las correcciones de la que más se le parece. */
export function wordOf(words: readonly Word[], strokes: readonly number[]): Word | undefined {
  const here = new Set(strokes);
  let best: Word | undefined, most = 0;
  for (const word of words) {
    const shared = word.strokes.filter((i) => here.has(i)).length;
    if (shared === strokes.length && shared === word.strokes.length) return word;
    if (word.said && shared > most) { best = word; most = shared; }
  }
  return best && { strokes: best.strokes, said: best.said! };
}
/** Lo dicho de una expresión con esos mismos trazos. */
function exactly({ words }: Page, strokes: readonly number[]): Partial<Word> {
  return words.find((word) => same(word.strokes, strokes)) ?? {};
}
/** Rehace los grupos formados a mano: cada trazo está en uno solo. */
function rebond(page: Page, strokes: readonly number[], rest: readonly (readonly number[])[]): Page {
  const now = [strokes, ...rest].filter((bond) => bond.length > 0), taken = new Set(now.flat());
  return { ...page, bonds: [...page.bonds.map((bond) => bond.filter((i) => !taken.has(i))).filter((bond) => bond.length > 0), ...now] };
}
/** Si el usuario la pasó a LaTeX: lo que se escriba al lado ya no es de ella. */
export const isPrinted = ({ words }: Page, strokes: readonly number[]): boolean => wordOf(words, strokes)?.printed === true;
const reword = (page: Page, word: Word): Page => ({ ...page, words: [...page.words.filter((other) => !other.strokes.some((i) => word.strokes.includes(i))), word] });

export function reduce(state: State, action: Action): State {
  const { page, past, next: undone } = state;
  const turn = (next: Page): State => ({ page: next, past: [...past, page].slice(-UNDO), next: [] });
  switch (action.type) {
    case 'draw': {
      const gone = scratched(action.stroke, page.strokes);
      if (gone) return turn(without(page, gone));
      if (page.strokes.length >= STROKES) return state;
      const { nib, neat, pixel = 1 } = action, { stroke, force } = neat ? tidy(action.stroke, nib?.force, pixel) : { stroke: action.stroke, force: nib?.force };
      const keys = keysOf(stroke, SMOOTH * pixel);
      const kept: Nib | null = nib ? { size: nib.size, ...(force && { force: keys.map((i) => force[i]!) }) } : null;
      return turn({ ...page, strokes: [...page.strokes, keys.flatMap((i) => [stroke[i * 2]!, stroke[i * 2 + 1]!])], nibs: [...page.nibs, kept] });
    }
    case 'erase': {
      const { gone, figures = [] } = action;
      if (!gone.length && !figures.length) return state;
      return turn({ ...without(page, gone), ...(page.figures && { figures: page.figures.filter((figure) => !figures.includes(figure)) }) });
    }
    case 'figure': {
      const { figure, instead } = action, old = page.figures ?? [];
      if (instead) return turn({ ...page, figures: old.map((other) => (other === instead ? figure : other)) });
      return old.length >= FIGURES ? state : turn({ ...page, figures: [...old, figure] });
    }
    case 'add': {
      // Si no caben todos, lo que sobra es lo más pequeño.
      const sizes = action.page.strokes.map((stroke) => { const frame = frameOf([stroke]); return widthOf(frame) + heightOf(frame); });
      const least = [...sizes].sort((a, b) => b - a)[STROKES - page.strokes.length] ?? -1, more = pick(action.page, sizes.flatMap((size, i) => (size > least ? [i] : [])));
      const added = action.page.figures?.slice(0, FIGURES - (page.figures?.length ?? 0)) ?? [];
      if (!more.strokes.length && !added.length) return state;
      const from = page.strokes.length, shift = <T extends { strokes: readonly number[] }>(item: T): T => ({ ...item, strokes: item.strokes.map((i) => i + from) });
      return turn({ strokes: [...page.strokes, ...more.strokes], nibs: [...page.nibs, ...more.nibs], fixes: [...page.fixes, ...more.fixes.map(shift)], words: [...page.words, ...more.words.map(shift)], bonds: [...page.bonds, ...more.bonds.map((bond) => bond.map((i) => i + from))], ...((page.figures || added.length > 0) && { figures: [...(page.figures ?? []), ...added] }) });
    }
    case 'move': {
      const to = new Map(action.strokes.map((i, k) => [i, action.to[k]!]));
      const { grows = 1 } = action, nibs = grows === 1 ? page.nibs : page.nibs.map((nib, i) => (nib && to.has(i) ? { ...nib, size: Math.min(Math.max(nib.size * grows, 0.1), 500) } : nib));
      const next = { ...page, nibs, strokes: page.strokes.map((stroke, i) => to.get(i) ?? stroke), ...(page.figures && { figures: page.figures.map((figure) => action.figures?.get(figure) ?? figure) }) };
      if (action.quiet) return { ...state, page: next };
      if (!action.together) return turn(next);
      const { together } = action, fresh = rebond(next, together, []);
      // El LaTeX escrito a mano taparía lo que se acaba de ajustar.
      return turn({ ...fresh, words: fresh.words.flatMap(({ typed, ...word }): Word[] => (typed === undefined || !same(word.strokes, together) ? [{ ...word, ...(typed !== undefined && { typed }) }] : word.said || word.printed ? [word] : [])) });
    }
    case 'bond': return turn(rebond(page, action.strokes, action.rest));
    case 'print': {
      if (!action.strokes.length) return state;
      const { printed: _, ...word } = { strokes: action.strokes, ...exactly(page, action.strokes) };
      const next = reword(rebond(page, action.strokes, action.rest), { ...word, ...(action.on && { printed: true }) });
      return turn({ ...next, words: next.words.filter(({ said, typed, printed }) => said || typed !== undefined || printed) });
    }
    case 'fix': {
      const others = page.fixes.filter((fix) => !fix.strokes.some((i) => action.fix.strokes.includes(i)));
      return turn({ ...page, fixes: [...others, action.fix] });
    }
    case 'say': return turn(reword(page, { ...exactly(page, action.strokes), strokes: action.strokes, said: action.said }));
    // Escribir letra a letra es un solo paso al deshacer.
    case 'type': {
      if (!action.strokes.length) return state;
      const before = wordOf(page.words, action.strokes), next = reword(page, { ...exactly(page, action.strokes), strokes: action.strokes, ...(before?.said && { said: before.said }), typed: action.text.slice(0, TYPED_LIMIT) });
      return before?.typed === undefined ? turn(next) : { page: next, past, next: [] };
    }
    case 'undo': return past.length ? { page: past.at(-1)!, past: past.slice(0, -1), next: [...undone, page] } : state;
    case 'redo': return undone.length ? { page: undone.at(-1)!, past: [...past, page], next: undone.slice(0, -1) } : state;
    case 'clear': return page.strokes.length || page.figures?.length ? turn(emptyPage) : state;
  }
}

/** Lo que el usuario dijo que es ese grupo de trazos, si dijo algo. */
export const fixOf = (fixes: readonly Fix[], strokes: readonly number[]): string | undefined => fixes.find((fix) => same(fix.strokes, strokes))?.label;
