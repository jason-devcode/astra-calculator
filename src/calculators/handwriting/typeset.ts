/** Dónde va cada fórmula en limpio: donde se escribió, y del tamaño de su letra. En una foto cada letra llega en trozos y no se puede medir (`Infinity`): ocupa lo que ocupaba. */
import { heightOf, widthOf, type Frame } from './ink';

/** Cuánto puede ocupar del ancho de lo escrito antes de encogerla. */
const WIDER = 1;
/** Tamaño de la fuente por cada altura de letra escrita. */
const PER_LETTER = 1.05;

export function placeOf(print: { readonly width: number; readonly height: number }, ink: Frame, letter: number): { x: number; y: number; size: number } {
  const size = Math.min(letter * PER_LETTER, (widthOf(ink) * WIDER) / Math.max(print.width, 0.1), (heightOf(ink) * 1.15) / Math.max(print.height, 0.1));
  return { size, x: ink.left + Math.max(widthOf(ink) - print.width * size, 0) / 2, y: ink.top + (heightOf(ink) - print.height * size) / 2 };
}
