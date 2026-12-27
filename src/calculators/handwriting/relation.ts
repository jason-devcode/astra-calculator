/** Si un símbolo sigue la línea de otro, o es su exponente o su subíndice. Tiene que coincidir con `context.py`, con el que se entrenó. */
import { heightOf, widthOf, type Frame } from './ink';
import type { Relation } from './layout';
import { run, type Network } from './network';
import type { Shape } from './symbols';

const SHAPES: readonly (Shape | 'fraction')[] = ['tall', 'digit', 'short', 'tail', 'fence', 'centered', 'mark', 'fraction'];
const PLACES = ['inline', 'above', 'below'] as const;

const sizeOf = (frame: Frame): number => Math.max(heightOf(frame), widthOf(frame) * 0.6, 1e-3);

export const relate = (network: Network): Relation => (base, next) => {
  const unit = sizeOf(base.frame), a = base.frame, b = next.frame;
  const measures = [(b.top - a.top) / unit, (b.bottom - a.bottom) / unit, (b.top + b.bottom - a.top - a.bottom) / 2 / unit, Math.log(sizeOf(b) / unit), (b.left - a.right) / unit];
  const input = [...measures.map((value) => Math.min(Math.max(value, -3), 3)), ...SHAPES.map((shape) => Number(shape === base.shape)), ...SHAPES.map((shape) => Number(shape === next.shape))];
  const scores = run(network, Float32Array.from(input));
  return PLACES[scores.indexOf(Math.max(...scores))]!;
};
