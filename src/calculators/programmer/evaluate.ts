import type { BinaryOperation, Env, Outcome, UnaryOperation, Word } from './contracts';
import { operations } from './operations';
import { wrap } from './word';

export interface Result {
  readonly value: Word;
  readonly carry: boolean;
}

const settle = (outcome: Outcome, env: Env): Result =>
  typeof outcome === 'bigint'
    ? { value: wrap(outcome, env.width), carry: env.carry }
    : { value: wrap(outcome.value, env.width), carry: outcome.carry };

const unary = (op: UnaryOperation, a: Word, env: Env): Result => settle(op.apply(a, env), env);
const binary = (op: BinaryOperation, a: Word, b: Word, env: Env): Result => settle(op.apply(a, b, env), env);

export function binaryOperation(id: string): BinaryOperation {
  const op = operations.get(id);
  if (op.arity !== 2) throw new Error(`${id} no es binaria`);
  return op;
}

export const evaluate = { unary, binary };
