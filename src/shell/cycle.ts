/**
 * Siguiente modo de un botón cíclico. Desde automático va primero a lo que difiere del
 * sistema, para que el primer toque siempre se note, y al final vuelve a automático.
 */
export function nextMode<T extends string>(mode: T | 'auto', system: T, all: readonly T[]): T | 'auto' {
  const order = [...all.filter((value) => value !== system), system];
  return mode === 'auto' ? order[0]! : (order[order.indexOf(mode) + 1] ?? 'auto');
}
