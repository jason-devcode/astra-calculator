import { createDecimalReducer, decimalState, type DecimalAction, type DecimalState } from '@/core/decimal-engine';
import type { Angle, Context } from './contracts';
import { operations } from './operations';

export interface State extends DecimalState<Context>, Context {
  /** Teclas 2ª y HYP. */
  readonly second: boolean;
  readonly hyperbolic: boolean;
}

export type Action =
  | DecimalAction
  | { type: 'second' | 'hyperbolic' }
  | { type: 'angle'; angle: Angle }
  | { type: 'notation'; exponential: boolean };

export const initialState: State = { ...decimalState, angle: 'deg', second: false, hyperbolic: false };

const decimals = createDecimalReducer<Context, State>(operations, ({ angle }) => ({ angle }));

/** Las acciones propias son ajustes: no tocan la cuenta, pero retiran un error que hubiera. */
export function reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'angle': return { ...state, error: null, angle: action.angle };
    case 'notation': return { ...state, error: null, exponential: action.exponential };
    case 'second': return { ...state, error: null, second: !state.second };
    case 'hyperbolic': return { ...state, error: null, hyperbolic: !state.hyperbolic };
    default: return decimals(state, action);
  }
}
