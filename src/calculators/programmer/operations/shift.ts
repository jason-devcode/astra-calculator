import { CalcError, type Env, type Operation, type Word } from '../contracts';
import { signed } from '../word';

/** Posiciones a desplazar, limitadas al ancho: más allá el resultado ya no cambia. */
function count(b: Word, { width }: Env): bigint {
  const n = signed(b, width);
  if (n < 0n) throw new CalcError('El desplazamiento no puede ser negativo');
  return n > BigInt(width) ? BigInt(width) : n;
}
const top = ({ width }: Env): bigint => BigInt(width - 1);

export const shift: Operation[] = [
  { id: 'lsh', label: 'Lsh', name: 'Desplazar a la izquierda', keys: ['<'], place: 'lower', arity: 2, precedence: 3, apply: (a, b, env) => a << count(b, env) },
  { id: 'rsh', label: 'Rsh', name: 'Desplazar a la derecha con signo', keys: ['>'], place: 'lower', arity: 2, precedence: 3, apply: (a, b, env) => signed(a, env.width) >> count(b, env) },
  { id: 'rshl', label: 'RshL', name: 'Desplazar a la derecha con ceros', place: 'lower', arity: 2, precedence: 3, apply: (a, b, env) => a >> count(b, env) },
  { id: 'rol', label: 'RoL', name: 'Rotar un bit a la izquierda', place: 'lower', arity: 1, apply: (a, env) => (a << 1n) | (a >> top(env)) },
  { id: 'ror', label: 'RoR', name: 'Rotar un bit a la derecha', place: 'lower', arity: 1, apply: (a, env) => (a >> 1n) | ((a & 1n) << top(env)) },
  {
    id: 'rcl', label: 'RcL', name: 'Rotar a la izquierda con acarreo', place: 'lower', arity: 1,
    apply: (a, env) => ({ value: (a << 1n) | BigInt(env.carry), carry: a >> top(env) === 1n }),
  },
  {
    id: 'rcr', label: 'RcR', name: 'Rotar a la derecha con acarreo', place: 'lower', arity: 1,
    apply: (a, env) => ({ value: (a >> 1n) | (BigInt(env.carry) << top(env)), carry: (a & 1n) === 1n }),
  },
];
