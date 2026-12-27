import type { Calculation, Replace, Sheets } from '@/core/contracts';

/** Une las hojas con las calculadoras sin que se conozcan. `go` abre una calculadora. */
export function createSheetsBridge(add: (calculator: string, calculation: Calculation) => Replace | undefined, go: (calculator: string) => void) {
  const handlers = new Map<string, (data: unknown, replace: Replace) => void>();
  /** Lo que espera a que su calculadora termine de abrirse. */
  let pending: { readonly calculator: string; readonly data: unknown; readonly replace: Replace } | null = null;

  return {
    open(calculator: string, data: unknown, replace: Replace): void {
      const handler = handlers.get(calculator);
      if (handler) return handler(data, replace);
      pending = { calculator, data, replace };
      go(calculator);
    },
    scope: (calculator: string): Sheets => ({
      add: (calculation) => add(calculator, calculation),
      onOpen(handler) {
        handlers.set(calculator, handler);
        if (pending?.calculator === calculator) {
          const { data, replace } = pending;
          pending = null;
          handler(data, replace);
        }
        return () => void handlers.delete(calculator);
      },
    }),
  };
}
