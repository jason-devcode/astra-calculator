/** Ajustes de imagen. Se ven en la pantalla con CSS y se aplican igual a lo que se lee. */
export interface Tone { readonly bright: number; readonly contrast: number }
export const plainTone: Tone = { bright: 1, contrast: 1 };

export const cssOf = ({ bright, contrast }: Tone): string => (bright === 1 && contrast === 1 ? '' : `brightness(${bright}) contrast(${contrast})`);

const within = (value: number): number => Math.min(Math.max(value, 0), 255);

/** La misma cuenta que hacen `brightness()` y `contrast()` en CSS. */
export const toned = ({ bright, contrast }: Tone, light: number): number => within((within(light * bright) - 127.5) * contrast + 127.5);
