/** Dibujo propio de un módulo para `Icon`: trazo de 24×24, o relleno si es `solid`. */
export interface Drawing {
  readonly d: string;
  readonly solid?: boolean;
}
