import type { DecimalError } from '@/core/decimal';
import type { BinaryOperation, ConstantOperation, UnaryOperation } from '@/core/decimal-engine';

export type Angle = 'deg' | 'rad' | 'grad';

/** De qué dependen las funciones, además de su argumento. */
export interface Context {
  readonly angle: Angle;
}

/** Códigos de `CalcError`; el texto es `error.<código>` en `i18n/`. */
export type ErrorCode = DecimalError | 'factorial' | 'tooLarge';

/** Qué tecla la enseña. */
interface Placement {
  /** Fila de la bandeja. `pad`: tiene sitio fijo en el teclado. Por defecto, `power`. */
  readonly place?: 'trig' | 'power' | 'pad';
  /** Función que ocupa su tecla con 2ª o con HYP. */
  readonly second?: string;
  readonly hyperbolic?: string;
}

export type Operation = (ConstantOperation | UnaryOperation<Context> | BinaryOperation) & Placement;
