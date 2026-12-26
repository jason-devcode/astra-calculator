import type { Dispose } from './contracts';

export interface Store<S, A> {
  readonly state: S;
  dispatch(action: A): void;
  /** Avisa solo cuando el estado cambia de referencia. */
  subscribe(listener: (state: S) => void): Dispose;
}

export function createStore<S, A>(initial: S, reduce: (state: S, action: A) => S): Store<S, A> {
  let state = initial;
  const listeners = new Set<(state: S) => void>();
  return {
    get state() {
      return state;
    },
    dispatch(action) {
      const next = reduce(state, action);
      if (next === state) return;
      state = next;
      for (const listener of listeners) listener(state);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
