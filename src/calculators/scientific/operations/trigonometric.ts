import type { Decimal } from '@/core/decimal';
import type { Angle, Context, Operation } from '../contracts';
import * as math from '../math';

type Extra = Pick<Operation, 'second' | 'hyperbolic' | 'keys'>;
type Function = (x: Decimal, angle: Angle) => Decimal;

/** Su resultado puede depender de la unidad. */
const measured = (id: string, label: string, apply: Function, extra: Extra = {}): Operation =>
  ({ id, label, place: 'trig', arity: 1, apply: (x, { angle }) => apply(x, angle), ...extra });

const UNITS: Record<Angle, string> = { deg: '°', rad: '', grad: 'ᵍ' };
/** Su argumento es un ángulo: se escribe con la unidad. */
const angular = (id: string, apply: Function, extra: Extra): Operation =>
  ({ ...measured(id, id, apply, extra), write: (x: string, { angle }: Context) => `${id}(${x}${UNITS[angle]})` }) as Operation;

export const trigonometric: Operation[] = [
  angular('sin', math.sin, { second: 'asin', hyperbolic: 'sinh', keys: ['s'] }),
  angular('cos', math.cos, { second: 'acos', hyperbolic: 'cosh', keys: ['o'] }),
  angular('tan', math.tan, { second: 'atan', hyperbolic: 'tanh', keys: ['t'] }),
  measured('asin', 'sin⁻¹', math.asin),
  measured('acos', 'cos⁻¹', math.acos),
  measured('atan', 'tan⁻¹', math.atan),
  measured('sinh', 'sinh', math.sinh, { second: 'asinh' }),
  measured('cosh', 'cosh', math.cosh, { second: 'acosh' }),
  measured('tanh', 'tanh', math.tanh, { second: 'atanh' }),
  measured('asinh', 'sinh⁻¹', math.asinh),
  measured('acosh', 'cosh⁻¹', math.acosh),
  measured('atanh', 'tanh⁻¹', math.atanh),
  { id: 'log', label: 'log', keys: ['l'], place: 'trig', second: 'exp10', arity: 1, apply: (x) => math.log10(x) },
  { id: 'ln', label: 'ln', keys: ['n'], place: 'trig', second: 'exp', arity: 1, apply: (x) => math.ln(x) },
  { id: 'pi', label: 'π', keys: ['p'], place: 'trig', second: 'e', arity: 0, value: math.pi },
];
