import { Registry } from '@/core/registry';
import type { Operation } from '../contracts';
import { arithmetic } from './arithmetic';
import { power } from './power';
import { trigonometric } from './trigonometric';

/** Añadir una función = añadir un objeto a una de estas listas; su tecla aparece sola en la bandeja. */
export const operations = new Registry<Operation>([...trigonometric, ...power, ...arithmetic]);

/** Teclas propias de la bandeja: las que no son la 2ª ni la hiperbólica de otra. */
const reached = new Set(operations.all().flatMap(({ second, hyperbolic }) => [second, hyperbolic]));
export const slots = operations.all().filter(({ id, place }) => place !== 'pad' && !reached.has(id));

/** Todo lo que puede llegar a enseñar una tecla. */
export function variants(slot: Operation): Operation[] {
  const next = [slot.second, slot.hyperbolic].filter((id) => id !== undefined).map((id) => operations.get(id));
  return [slot, ...next.flatMap(variants)];
}

export function visible(slot: Operation, second: boolean, hyperbolic: boolean): Operation {
  const base = hyperbolic && slot.hyperbolic ? operations.get(slot.hyperbolic) : slot;
  return second && base.second ? operations.get(base.second) : base;
}
