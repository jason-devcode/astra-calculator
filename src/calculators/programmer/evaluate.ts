import type { BinaryOperation, Env, Outcome, UnaryOperation, Word } from './contracts';
import { operations } from './operations';
import { wrap } from './word';

export type Token =
  | { readonly type: 'number'; readonly value: Word }
  | { readonly type: 'operator'; readonly id: string }
  | { readonly type: 'open' }
  | { readonly type: 'close' };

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

/**
 * Shunting-yard. Con `partial`, devuelve lo que ya se puede calcular al final de una
 * expresión incompleta: `2 + 3 +` da 5 y `2 + 3 ×` da 3.
 */
function expression(tokens: readonly Token[], env: Env, partial = false): Result {
  const values: Word[] = [];
  const pending: (BinaryOperation | '(')[] = [];
  let carry = env.carry;

  const applyWhile = (test: (op: BinaryOperation) => boolean): void => {
    for (let op = pending.at(-1); op && op !== '(' && test(op); op = pending.at(-1)) {
      pending.pop();
      const b = values.pop()!;
      const a = values.pop()!;
      const result = binary(op, a, b, { width: env.width, carry });
      values.push(result.value);
      carry = result.carry;
    }
  };

  for (const token of tokens) {
    if (token.type === 'number') values.push(token.value);
    else if (token.type === 'open') pending.push('(');
    else if (token.type === 'close') {
      applyWhile(() => true);
      pending.pop();
    } else {
      const op = binaryOperation(token.id);
      applyWhile((previous) => previous.precedence >= op.precedence);
      pending.push(op);
    }
  }
  if (!partial) applyWhile(() => true);
  return { value: values.at(-1) ?? 0n, carry };
}

export const evaluate = { unary, binary, expression };
