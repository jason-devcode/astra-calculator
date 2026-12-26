import { createDecimalReducer, decimalState, type DecimalState } from '@/core/decimal-engine';
import { operations } from './operations';

export type State = DecimalState;

export const initialState: State = decimalState;

/** Sin acciones propias: todo es del motor común. */
export const reduce = createDecimalReducer<object, State>(operations, () => ({}));
