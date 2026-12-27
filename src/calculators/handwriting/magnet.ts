/**
 * El imán del papel: al hacer una pausa, la expresión se apoya en la línea más cercana, como en un cuaderno. Se mueve entera:
 * empujar cada trazo por su lado separaba los de una misma letra, y se leía peor (67 % de aciertos en vez de 73 %).
 */
import { boundsOf } from './group';
import { frameOf, heightOf, widthOf, type Stroke } from './ink';
import type { Paper } from './paper';

/** Lo que mide una letra, en huecos entre líneas. Más pequeño es un punto; más grande, una integral. */
const LETTER = [0.3, 2] as const;
/** Desde qué parte del ancho una raya es la de una fracción: esa se apoya en la línea. */
const BAR = 0.4;
/** Letras cuyas bases distan menos que esto, en huecos, están en el mismo renglón. */
const LEVEL = 0.2;
/** Menos que esto no merece moverse. */
const LEAST = 0.05;

/** Cuánto bajar o subir esos trazos; 0 si ya están en su sitio o el papel no tiene líneas. */
export function magnet(strokes: readonly Stroke[], { kind, gap }: Paper): number {
  if (kind === 'blank' || !strokes.length) return 0;
  const frames = strokes.map((stroke) => frameOf([stroke])), wide = widthOf(boundsOf(strokes, strokes.map((_, i) => i)));
  const [bar] = frames.filter((frame) => widthOf(frame) > Math.max(wide * BAR, gap) && heightOf(frame) < widthOf(frame) * 0.12).sort((a, b) => widthOf(b) - widthOf(a));
  const bases = frames.filter((frame) => heightOf(frame) > gap * LETTER[0] && heightOf(frame) < gap * LETTER[1]).map((frame) => frame.bottom);
  // El renglón es donde se apoyan más letras; los exponentes y los índices quedan fuera.
  const crowd = (base: number): number => bases.filter((other) => Math.abs(other - base) < gap * LEVEL).length;
  const [main] = [...bases].sort((a, b) => crowd(b) - crowd(a)), line = bar ? (bar.top + bar.bottom) / 2 : main;
  if (line === undefined) return 0;
  const move = Math.round(line / gap) * gap - line;
  return Math.abs(move) < gap * LEAST ? 0 : move;
}
