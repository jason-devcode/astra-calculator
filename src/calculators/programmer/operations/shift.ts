import { CalcError } from '@/core/flow';
import type { Env, Operation, Word } from '../contracts';
import { read } from '../word';

/** Posiciones a desplazar, limitadas al ancho: más allá el resultado ya no cambia. */
function count(b: Word, env: Env): bigint {
  const { width } = env;
  const n = read(b, env);
  if (n < 0n) throw new CalcError('negativeShift');
  return n > BigInt(width) ? BigInt(width) : n;
}
const top = ({ width }: Env): bigint => BigInt(width - 1);

export const shift: Operation[] = [
  { id: 'lsh', label: 'Lsh', keys: ['<'], place: 'lower', arity: 2, precedence: 3, apply: (a, b, env) => a << count(b, env) },
  { id: 'rsh', label: 'Rsh', keys: ['>'], place: 'lower', arity: 2, precedence: 3, apply: (a, b, env) => a >> count(b, env) },
  { id: 'rol', label: 'RoL', place: 'lower', arity: 1, apply: (a, env) => (a << 1n) | (a >> top(env)) },
  { id: 'ror', label: 'RoR', place: 'lower', arity: 1, apply: (a, env) => (a >> 1n) | ((a & 1n) << top(env)) },
  {
    id: 'rcl', label: 'RcL', place: 'lower', arity: 1,
    apply: (a, env) => ({ value: (a << 1n) | BigInt(env.carry), carry: a >> top(env) === 1n }),
  },
  {
    id: 'rcr', label: 'RcR', place: 'lower', arity: 1,
    apply: (a, env) => ({ value: (a >> 1n) | (BigInt(env.carry) << top(env)), carry: (a & 1n) === 1n }),
  },
];
