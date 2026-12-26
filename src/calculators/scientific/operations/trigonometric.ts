import type { Decimal } from '@/core/decimal';
import type { Angle, Operation } from '../contracts';
import * as math from '../math';

const angular = (id: string, label: string, apply: (x: Decimal, angle: Angle) => Decimal, extra: Partial<Operation> = {}): Operation =>
  ({ id, label, place: 'trig', arity: 1, apply, ...extra }) as Operation;

export const trigonometric: Operation[] = [
  angular('sin', 'sin', math.sin, { angular: true, second: 'asin', hyperbolic: 'sinh', keys: ['s'] }),
  angular('cos', 'cos', math.cos, { angular: true, second: 'acos', hyperbolic: 'cosh', keys: ['o'] }),
  angular('tan', 'tan', math.tan, { angular: true, second: 'atan', hyperbolic: 'tanh', keys: ['t'] }),
  angular('asin', 'sin⁻¹', math.asin),
  angular('acos', 'cos⁻¹', math.acos),
  angular('atan', 'tan⁻¹', math.atan),
  angular('sinh', 'sinh', math.sinh, { second: 'asinh' }),
  angular('cosh', 'cosh', math.cosh, { second: 'acosh' }),
  angular('tanh', 'tanh', math.tanh, { second: 'atanh' }),
  angular('asinh', 'sinh⁻¹', math.asinh),
  angular('acosh', 'cosh⁻¹', math.acosh),
  angular('atanh', 'tanh⁻¹', math.atanh),
  { id: 'log', label: 'log', keys: ['l'], place: 'trig', second: 'exp10', arity: 1, apply: math.log10 },
  { id: 'ln', label: 'ln', keys: ['n'], place: 'trig', second: 'exp', arity: 1, apply: math.ln },
  { id: 'pi', label: 'π', keys: ['p'], place: 'trig', second: 'e', arity: 0, value: math.pi },
];
