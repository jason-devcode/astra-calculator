import type { Calculation, Sheets } from '@/core/contracts';

/** Une las hojas con las calculadoras sin que se conozcan. `go` abre una calculadora. */
export function createSheetsBridge(add: (calculator: string, calculation: Calculation) => void, go: (calculator: string) => void) {
  const handlers = new Map<string, (data: unknown) => void>();
  /** Lo que espera a que su calculadora termine de abrirse. */
  let pending: { readonly calculator: string; readonly data: unknown } | null = null;

  return {
    open(calculator: string, data: unknown): void {
      const handler = handlers.get(calculator);
      if (handler) return handler(data);
      pending = { calculator, data };
      go(calculator);
    },
    scope: (calculator: string): Sheets => ({
      add: (calculation) => add(calculator, calculation),
      onOpen(handler) {
        handlers.set(calculator, handler);
        if (pending?.calculator === calculator) {
          const { data } = pending;
          pending = null;
          handler(data);
        }
        return () => void handlers.delete(calculator);
      },
    }),
  };
}
