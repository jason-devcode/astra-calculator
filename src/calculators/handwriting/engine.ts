/** Lo escrito y lo corregido. No sabe de pantallas ni de redes. */
import { frameOf, heightOf, keysOf, scratched, simplify, widthOf, type Nib, type Stroke } from './ink';
import type { Said } from './said';
import { tidy } from './tidy';
import { TYPED_LIMIT } from './typed';

/** «Estos trazos son este símbolo», dicho por el usuario. */
export interface Fix { readonly strokes: readonly number[]; readonly label: string }
export interface Page {
  readonly strokes: readonly Stroke[];
  /** Uno por trazo; null en los que no se escribieron aquí. */
  readonly nibs?: readonly (Nib | null)[];
  readonly fixes: readonly Fix[];
  /** Correcciones sobre la fórmula leída entera. */
  readonly said?: Said;
  /** Salió de una foto: sus trazos no van en el orden en que se escribieron. */
  readonly photo?: true;
  /** LaTeX escrito a mano: vale más que lo leído, hasta que cambien los trazos. */
  readonly typed?: string;
}
export interface State {
  readonly page: Page;
  /** Páginas anteriores, para deshacer. No se guardan entre sesiones. */
  readonly past: readonly Page[];
  /** Lo deshecho, para rehacer: lo último, al final. */
  readonly next: readonly Page[];
}
export type Action =
  | { readonly type: 'draw'; readonly stroke: Stroke; readonly nib?: Nib; /** Con el trazo inteligente. */ readonly neat?: boolean }
  | { readonly type: 'erase'; readonly gone: readonly number[] }
  | { readonly type: 'photo'; readonly strokes: readonly Stroke[] }
  | { readonly type: 'fix'; readonly fix: Fix }
  | { readonly type: 'say'; readonly said: Said }
  | { readonly type: 'type'; readonly text: string }
  | { readonly type: 'open'; readonly page: Page }
  | { readonly type: 'undo' | 'redo' | 'clear' };

export const STROKES = 400;
const UNDO = 100;
/** Desvío, en píxeles, que nadie nota y ahorra casi todos los puntos. */
const SMOOTH = 0.2;

export const emptyPage: Page = { strokes: [], fixes: [] };
export const initialState: State = { page: emptyPage, past: [], next: [] };

const same = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((value) => b.includes(value));

function without(page: Page, gone: readonly number[]): Page {
  const { strokes, fixes, nibs } = page;
  const kept = strokes.flatMap((_, i) => (gone.includes(i) ? [] : [i]));
  return {
    ...page,
    strokes: kept.map((i) => strokes[i]!),
    ...(nibs && { nibs: kept.map((i) => nibs[i] ?? null) }),
    fixes: fixes.filter((fix) => !fix.strokes.some((i) => gone.includes(i))).map((fix) => ({ ...fix, strokes: fix.strokes.map((i) => kept.indexOf(i)) })),
  };
}

export function reduce(state: State, action: Action): State {
  const { page, past, next: undone } = state;
  const { typed: _, ...drawn } = page;
  const turn = (next: Page): State => ({ page: next, past: [...past, page].slice(-UNDO), next: [] });
  switch (action.type) {
    case 'draw': {
      const gone = scratched(action.stroke, page.strokes);
      if (gone) return turn(without(drawn, gone));
      if (page.strokes.length >= STROKES) return state;
      const { nib, neat } = action, { stroke, force } = neat ? tidy(action.stroke, nib?.force) : { stroke: action.stroke, force: nib?.force };
      const keys = keysOf(stroke, SMOOTH);
      const kept: Nib | null = nib ? { size: nib.size, ...(force && { force: keys.map((i) => force[i]!) }) } : null;
      const nibs = kept || page.nibs ? { nibs: [...page.strokes.map((_, i) => page.nibs?.[i] ?? null), kept] } : {};
      return turn({ ...drawn, ...nibs, strokes: [...page.strokes, keys.flatMap((i) => [stroke[i * 2]!, stroke[i * 2 + 1]!])] });
    }
    case 'erase': return action.gone.length ? turn(without(drawn, action.gone)) : state;
    case 'photo': {
      // Si hay demasiados, lo que sobra es lo más pequeño.
      const sizes = action.strokes.map((stroke) => { const frame = frameOf([stroke]); return widthOf(frame) + heightOf(frame); });
      const least = [...sizes].sort((a, b) => b - a)[STROKES] ?? -1;
      return turn({ strokes: action.strokes.filter((_, i) => sizes[i]! > least).map((stroke) => simplify(stroke, SMOOTH)), fixes: [], photo: true });
    }
    case 'fix': {
      const others = page.fixes.filter((fix) => !fix.strokes.some((i) => action.fix.strokes.includes(i)));
      return turn({ ...page, fixes: [...others, action.fix] });
    }
    // Escribir letra a letra es un solo paso al deshacer.
    case 'type': {
      if (!page.strokes.length) return state;
      const next = { ...page, typed: action.text.slice(0, TYPED_LIMIT) };
      return page.typed === undefined ? turn(next) : { page: next, past, next: [] };
    }
    case 'open': return turn(action.page);
    case 'say': return turn({ ...page, said: action.said });
    case 'undo': return past.length ? { page: past.at(-1)!, past: past.slice(0, -1), next: [...undone, page] } : state;
    case 'redo': return undone.length ? { page: undone.at(-1)!, past: [...past, page], next: undone.slice(0, -1) } : state;
    case 'clear': return page.strokes.length ? turn(emptyPage) : state;
  }
}

/** Lo que el usuario dijo que es ese grupo de trazos, si dijo algo. */
export const fixOf = (fixes: readonly Fix[], strokes: readonly number[]): string | undefined => fixes.find((fix) => same(fix.strokes, strokes))?.label;
