import { decimal, mul, type Decimal } from '@/core/decimal';
import { algebraOf, type DecimalOperation } from '@/core/decimal-engine';
import { basic } from '@/core/decimal-operations';
import { evaluate } from '@/core/flow';
import { Registry } from '@/core/registry';

const HUNDREDTH = decimal('0.01');

const percent: DecimalOperation = {
  id: 'percent', label: '%', keys: ['%'], arity: 1,
  write: (x) => `${x}%`,
  /** Tras + o −, es un porcentaje de lo que se lleva calculado: 200 + 10 % es 220. */
  apply(x, _, flow): Decimal {
    const part = mul(x, HUNDREDTH);
    const last = flow.tokens.at(-1);
    if (last?.type !== 'operator' || (last.id !== 'add' && last.id !== 'sub')) return part;
    return mul(evaluate(flow.tokens.slice(0, -1), algebraOf(operations))!, part);
  },
};

/** Añadir una función = añadir un objeto aquí y su tecla en View.astro. */
export const operations: Registry<DecimalOperation> = new Registry<DecimalOperation>([percent, ...Object.values(basic)]);
