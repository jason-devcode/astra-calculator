/** LaTeX escrito por el usuario, cuando lo leído no se arregla símbolo a símbolo. */
import { FUNCTIONS } from './symbols';

export const TYPED_LIMIT = 2000;

/** Otras maneras de escribir lo mismo. */
const ALIASES: Readonly<Record<string, string>> = {
  '\\dfrac': '\\frac', '\\tfrac': '\\frac', '\\to': '\\rightarrow', '\\gets': '\\leftarrow', '\\leq': '\\le', '\\geq': '\\ge', '\\neq': '\\ne', '\\implies': '\\Rightarrow', '\\land': '\\wedge', '\\lor': '\\vee', '\\lnot': '\\neg',
  '\\lbrace': '\\{', '\\rbrace': '\\}', '\\lvert': '|', '\\rvert': '|', '\\vert': '|', '\\lVert': '\\|', '\\rVert': '\\|', '\\Vert': '\\|', '\\varnothing': '\\emptyset', '\\bar': '\\overline', '\\setminus': '\\backslash', "'": '\\prime',
};
/** No se dibujan: solo dan tamaño o espacio. */
const SILENT: ReadonlySet<string> = new Set(['\\left', '\\right', '\\big', '\\Big', '\\bigg', '\\Bigg', '\\displaystyle', '\\limits', '\\,', '\\;', '\\:', '\\!', '\\ ', '\\quad', '\\qquad', '$']);
const FENCES: Readonly<Record<string, readonly [open: string, close: string]>> = { matrix: ['', ''], pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['\\{', '\\}'], vmatrix: ['|', '|'], Vmatrix: ['\\|', '\\|'] };

/** Los trozos que entiende `boxOf`. */
export function tokensOf(text: string): string[] {
  const plain = text
    .replace(/\\operatorname\*?\s*\{\s*([a-zA-Z]+)\s*\}/g, (_, name: string) => (FUNCTIONS.includes(name) ? `\\${name} ` : name))
    .replace(/\\(begin|end)\s*\{\s*([a-zA-Z]+)\s*\}/g, (_, side: string, name: string) => {
      const fence = FENCES[name];
      if (!fence) return '';
      return side === 'begin' ? `${fence[0]}\\begin{matrix}` : `\\end{matrix}${fence[1]}`;
    })
    .replace(/\\cdots(?![a-zA-Z])/g, '\\cdot\\cdot\\cdot ').replace(/\\l?dots(?![a-zA-Z])/g, '...');
  const tokens = (plain.match(/\\[a-zA-Z]+|\\.|[^\s\\]/gu) ?? []).filter((token) => !SILENT.has(token)).map((token) => ALIASES[token] ?? token);
  // f' es f^{\prime}
  return tokens.flatMap((token, i) => {
    if (token !== '\\prime' || tokens[i - 1] === '{' || tokens[i - 1] === '^') return [token];
    if (tokens[i - 1] === '\\prime') return [];
    let count = 1;
    while (tokens[i + count] === '\\prime') count++;
    return ['^', '{', ...Array.from({ length: count }, () => '\\prime'), '}'];
  });
}
