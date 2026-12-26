/** Contratos internos de la calculadora de programador. */

export type Width = 8 | 16 | 32 | 64;
export type Base = 2 | 8 | 10 | 16;

/** Patrón de bits, siempre en [0, 2^width). El signo es solo una lectura (`Env.signed`). */
export type Word = bigint;

export interface Env {
  readonly width: Width;
  readonly carry: boolean;
  /** Si los números se leen en complemento a dos. */
  readonly signed: boolean;
}

/** Un resultado sin truncar; el motor lo ajusta al ancho. `carry` solo si la operación lo modifica. */
export type Outcome = bigint | { readonly value: bigint; readonly carry: boolean };

interface OperationInfo {
  readonly id: string;
  /** Texto de la tecla. */
  readonly label: string;
  /** Nombre accesible. */
  readonly name: string;
  /** `event.key` que la activan. */
  readonly keys?: readonly string[];
  /** `upper`: bandeja, grupo de arriba (por defecto). `lower`: grupo de abajo, mover bits. `pad`: teclado. */
  readonly place?: 'upper' | 'lower' | 'pad';
}

export interface BinaryOperation extends OperationInfo {
  readonly arity: 2;
  /** Mayor se evalúa antes; a igualdad, de izquierda a derecha. */
  readonly precedence: number;
  apply(a: Word, b: Word, env: Env): Outcome;
}

export interface UnaryOperation extends OperationInfo {
  readonly arity: 1;
  /** Modifica el número que se está escribiendo sin darlo por terminado (p. ej. ±). */
  readonly keepsTyping?: boolean;
  apply(a: Word, env: Env): Outcome;
}

export type Operation = BinaryOperation | UnaryOperation;

/** Error esperable de cálculo; su mensaje se muestra al usuario. */
export class CalcError extends Error {}
