import type { Slot } from './document';
import { initialWindow, type Window } from './window';

/** Filas disponibles. Cada una tiene su color: quitar una no cambia el de las demás. */
export const SLOTS = 12;
export const TEXT_LIMIT = 200;

export interface State {
  readonly slots: readonly (Slot | null)[];
  readonly window: Window;
}
export type Action =
  | { type: 'edit'; index: number; text: string }
  | { type: 'toggle' | 'remove'; index: number }
  | { type: 'add' }
  /** Crea el deslizador que le falta a una función. */
  | { type: 'create'; name: string }
  | { type: 'window'; window: Window };

const EMPTY: Slot = { text: '', visible: true };

export const initialState: State = { slots: [EMPTY, ...Array<null>(SLOTS - 1).fill(null)], window: initialWindow };

/** Fila por escribir: la que ya esté vacía o el primer hueco. −1 si no queda sitio. */
export function blankRow({ slots }: Pick<State, 'slots'>): number {
  const blank = slots.findIndex((slot) => slot?.text.trim() === '');
  return blank < 0 ? slots.indexOf(null) : blank;
}

export function reduce(state: State, action: Action): State {
  const { slots } = state;
  const put = (index: number, slot: Slot | null): State => ({ ...state, slots: slots.with(index, slot) });
  switch (action.type) {
    case 'edit': return put(action.index, { visible: slots[action.index]?.visible ?? true, text: action.text.slice(0, TEXT_LIMIT) });
    case 'toggle': {
      const slot = slots[action.index];
      return slot ? put(action.index, { ...slot, visible: !slot.visible }) : state;
    }
    case 'remove': {
      const next = put(action.index, null);
      return next.slots.some(Boolean) ? next : { ...state, slots: initialState.slots };
    }
    case 'add':
    case 'create': {
      const free = blankRow(state);
      if (free < 0) return state;
      return put(free, action.type === 'add' ? EMPTY : { visible: true, text: `${action.name} = 1` });
    }
    case 'window': return { ...state, window: action.window };
  }
}
