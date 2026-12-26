import type { Decimal, DecimalError } from '@/core/decimal';

export type Angle = 'deg' | 'rad' | 'grad';

/** Códigos de `CalcError`; el texto es `error.<código>` en `i18n/`. */
export type ErrorCode = DecimalError | 'domain' | 'factorial' | 'tooLarge' | 'tooLong';

interface OperationInfo {
  readonly id: string;
  /** Texto de la tecla, igual en todos los idiomas. Su nombre accesible es `op.<id>` en `i18n/`. */
  readonly label: string;
  /** `event.key` que la activan. */
  readonly keys?: readonly string[];
  /** Fila de la bandeja. `pad`: tiene sitio fijo en el teclado. Por defecto, `power`. */
  readonly place?: 'trig' | 'power' | 'pad';
  /** Función que ocupa su tecla con 2ª o con HYP. */
  readonly second?: string;
  readonly hyperbolic?: string;
}

export interface ConstantOperation extends OperationInfo {
  readonly arity: 0;
  value(): Decimal;
}

export interface UnaryOperation extends OperationInfo {
  readonly arity: 1;
  /** Cómo se escribe en la expresión. Por defecto, `label(x)`. */
  write?(argument: string): string;
  /** Su argumento es un ángulo: se escribe con su unidad. */
  readonly angular?: boolean;
  apply(x: Decimal, angle: Angle): Decimal;
}

export interface BinaryOperation extends OperationInfo {
  readonly arity: 2;
  /** Mayor se evalúa antes; a igualdad, de izquierda a derecha. */
  readonly precedence: number;
  /** Cómo se escribe entre los operandos. Por defecto, `label`. */
  readonly infix?: string;
  apply(a: Decimal, b: Decimal): Decimal;
}

export type Operation = ConstantOperation | UnaryOperation | BinaryOperation;
