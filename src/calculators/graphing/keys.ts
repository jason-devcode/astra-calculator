/** Teclas del panel, por pestañas. Solo se usa al compilar. */
export interface GraphKey {
  readonly label: string;
  /** Lo que escribe (véase `type` en edit.ts); sin él, `action`. */
  readonly insert?: string;
  readonly action?: 'erase' | 'left' | 'right' | 'enter' | 'shift';
  readonly digit?: boolean;
  /** Columnas que ocupa. */
  readonly wide?: number;
}

const write = (insert: string, label = insert): GraphKey => ({ insert, label });
const digit = (label: string): GraphKey => ({ insert: label, label, digit: true });
const left: GraphKey = { label: '←', action: 'left' };
const right: GraphKey = { label: '→', action: 'right' };
const erase: GraphKey = { label: '⌫', action: 'erase' };
const enter: GraphKey = { label: '↵', action: 'enter' };
const letters = (row: string): GraphKey[] => [...row].map((letter) => write(letter));
const functions = (...names: string[]): GraphKey[] => names.map((name) => write(`${name}(_)`, name));

export const TABS: readonly { readonly id: string; readonly label: string; readonly columns: number; readonly keys: readonly GraphKey[] }[] = [
  {
    id: 'numbers', label: '123', columns: 8,
    keys: [
      write('x'), write('y'), write('^(2)_', 'x²'), write('^(_)', 'xⁿ'), digit('7'), digit('8'), digit('9'), write('/(_)', '÷'),
      write('π'), write('e'), write('√(_)', '√'), write('|_|', '|x|'), digit('4'), digit('5'), digit('6'), write('*', '×'),
      write('(_)', '('), write(')'), write('='), write(', ', ','), digit('1'), digit('2'), digit('3'), write('-', '−'),
      left, right, erase, enter, { ...digit('0'), wide: 2 }, digit('.'), write('+'),
    ],
  },
  {
    id: 'functions', label: 'f(x)', columns: 6,
    keys: [
      ...functions('sin', 'cos', 'tan'), write('asin(_)', 'sin⁻¹'), write('acos(_)', 'cos⁻¹'), write('atan(_)', 'tan⁻¹'),
      ...functions('sinh', 'cosh', 'tanh', 'ln', 'log'), write('e^(_)', 'eˣ'),
      write('√(_)', '√'), write('cbrt(_)', '∛'), write('|_|', '|x|'), ...functions('floor', 'ceil', 'round'),
      ...functions('sign'), write('(_)', '('), write(')'), left, right, erase,
    ],
  },
  {
    id: 'letters', label: 'abc', columns: 10,
    keys: [
      ...letters('qwertyuiop'), ...letters('asdfghjkl'), write('='), ...letters('zxcvbnm'), write('(_)', '('), write(')'), erase,
      { label: '⇧', action: 'shift', wide: 2 }, left, right, { ...write(' ', '␣'), wide: 3 }, write(', ', ','), { ...enter, wide: 2 },
    ],
  },
];
