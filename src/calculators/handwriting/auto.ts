/** Ajuste automático: mira la imagen y elige los filtros que ayudan a leerla. */
import { clearedOf, topOf, type Pixels } from './filters';
import { plainTone, toneOf, type Tone } from './tone';

/** Lo oscura que queda la tinta en la pantalla, de 0 a 1. */
const DEEP = 0.9;
/** Una cuadrícula más pálida que esta parte del boli ya no estorba al leer (photo.ts): quitarla solo puede estropear algo. En 36 fotos simuladas, las tenues llegaban a 0,50 y las marcadas empezaban en 0,54. */
const MARKED = 0.52;

/**
 * Solo lo que se ha medido que ayuda: quitar la cuadrícula si la hay. Con ella va estirar la luz, que no cambia lo que se lee pero deja ver
 * lo que queda. Si no la hay, no toca nada: la nitidez y el desenfoque no leían mejor, y aplanar el papel leía peor las pizarras.
 */
export function autoTone(image: Pixels, unit: number): Tone {
  const { plate, strength } = clearedOf(image, unit);
  if (strength < MARKED) return plainTone;
  // Una recta que deja el papel en blanco y la tinta casi en negro: brillo y contraste, en ese orden.
  const slope = Math.min(DEEP / Math.max(topOf(plate.ink, 0.002), 0.3), 1.75), contrast = Math.max(2 * slope - 1, 1), round = (value: number): number => Math.round(value * 20) / 20;
  return toneOf({ grid: 1, contrast: round(contrast), bright: round(slope > 1 ? slope / contrast : 1) });
}
