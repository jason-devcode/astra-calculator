import { dependentsOf, type Slot } from './document';
import { defaults, NAME_LIMIT, THICKNESS, type Settings, type TextSetting, type Toggle } from './settings';
import type { Slider } from './slider';
import { initialWindow, type Window } from './window';

/** Filas disponibles. Cada una tiene su color: quitar una no cambia el de las demás. */
export const SLOTS = 12;
export const TEXT_LIMIT = 200;

export interface State {
  readonly slots: readonly (Slot | null)[];
  readonly window: Window;
  readonly settings: Settings;
}
export type Action =
  | { type: 'edit'; index: number; text: string }
  | { type: 'toggle'; index: number }
  /** Quita la fila y las que dependen de ella. */
  | { type: 'remove'; index: number }
  | { type: 'slider'; index: number; slider: Slider }
  | { type: 'add' }
  /** Crea el deslizador que le falta a una función. */
  | { type: 'create'; name: string }
  | { type: 'open'; scene: State }
  | { type: 'window'; window: Window }
  | { type: 'switch'; name: Toggle }
  | { type: 'thickness'; value: number }
  | { type: 'name'; name: TextSetting; text: string }
  | { type: 'defaults' };

const EMPTY: Slot = { text: '', visible: true };

export const initialState: State = { slots: [EMPTY, ...Array<null>(SLOTS - 1).fill(null)], window: initialWindow, settings: defaults };

/** Fila por escribir: la que ya esté vacía o el primer hueco. −1 si no queda sitio. */
export function blankRow({ slots }: Pick<State, 'slots'>): number {
  const blank = slots.findIndex((slot) => slot?.text.trim() === '');
  return blank < 0 ? slots.indexOf(null) : blank;
}

export function reduce(state: State, action: Action): State {
  const { slots } = state;
  const put = (index: number, slot: Slot | null): State => ({ ...state, slots: slots.with(index, slot) });
  const set = (part: Partial<Settings>): State => ({ ...state, settings: { ...state.settings, ...part } });
  switch (action.type) {
    case 'edit': return put(action.index, { ...(slots[action.index] ?? EMPTY), text: action.text.slice(0, TEXT_LIMIT) });
    case 'slider': {
      const slot = slots[action.index];
      return slot ? put(action.index, { ...slot, slider: action.slider }) : state;
    }
    case 'toggle': {
      const slot = slots[action.index];
      return slot ? put(action.index, { ...slot, visible: !slot.visible }) : state;
    }
    case 'remove': {
      const lost = [action.index, ...dependentsOf(slots, action.index)];
      const next = { ...state, slots: slots.map((slot, i) => (lost.includes(i) ? null : slot)) };
      return next.slots.some(Boolean) ? next : { ...state, slots: initialState.slots };
    }
    case 'add':
    case 'create': {
      const free = blankRow(state);
      if (free < 0) return state;
      return put(free, action.type === 'add' ? EMPTY : { visible: true, text: `${action.name} = 1` });
    }
    case 'open': return action.scene;
    case 'window': return { ...state, window: action.window };
    case 'switch': return set({ [action.name]: !state.settings[action.name] });
    case 'thickness': return set({ thickness: Math.min(THICKNESS.max, Math.max(THICKNESS.min, action.value || defaults.thickness)) });
    case 'name': return set({ [action.name]: action.text.slice(0, NAME_LIMIT) });
    case 'defaults': return { ...state, settings: defaults };
  }
}
