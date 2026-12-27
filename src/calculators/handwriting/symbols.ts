/** Lo que se sabe de cada símbolo aparte de su dibujo. Los nombres son su LaTeX, que es lo que devuelve la red. */

/** Cómo ocupa un símbolo la altura de la línea. */
export type Shape = 'tall' | 'digit' | 'short' | 'tail' | 'fence' | 'centered' | 'mark';

const list = (text: string): readonly string[] => text.split(' ');
const shapes: Readonly<Record<Exclude<Shape, 'tall'>, ReadonlySet<string>>> = {
  digit: new Set('0123456789'), // aparte de las letras altas: casi nunca llevan subíndice
  short: new Set(list('a c e m n o r s u v w x z \\alpha \\epsilon \\varepsilon \\iota \\kappa \\nu \\pi \\sigma \\tau \\upsilon \\omega \\varpi \\varsigma \\infty')),
  tail: new Set(list('g p q y \\gamma \\eta \\mu \\rho \\chi \\varphi')),
  fence: new Set(list('( ) [ ] \\{ \\} | / \\int \\oint \\sum \\prod j \\zeta \\xi \\beta \\phi \\psi \\langle \\rangle')),
  centered: new Set(list('+ - = < > * \\times \\cdot \\pm \\mp \\div \\le \\ge \\ne \\approx \\sim \\simeq \\equiv \\cong \\rightarrow \\leftarrow \\Rightarrow \\Leftrightarrow \\leftrightarrow \\mapsto \\in \\subset \\subseteq \\cup \\cap \\circ \\bullet \\otimes \\oplus \\propto \\ll \\gg \\frac \\overline')),
  mark: new Set(list(', . ; : \\prime')),
};
export const shapeOf = (label: string): Shape => (Object.keys(shapes) as (keyof typeof shapes)[]).find((shape) => shapes[shape].has(label)) ?? 'tall';

/** Una raya puede ser cualquiera de estas cosas: decide lo que tenga alrededor. */
const bars = new Set(list('- \\frac \\overline \\underline'));
export const isBar = (label: string): boolean => bars.has(label);

const operators = new Set(list('+ - = < > * \\times \\cdot \\pm \\mp \\div \\le \\ge \\ne \\approx \\sim \\simeq \\equiv \\cong \\rightarrow \\leftarrow \\Rightarrow \\Leftrightarrow \\leftrightarrow \\mapsto \\in \\subset \\subseteq \\cup \\cap'));
/** Signos que van entre dos cosas: nunca llevan exponente. */
export const isOperator = (label: string): boolean => operators.has(label);
const limited = new Set(list('\\sum \\prod \\bigcup \\bigcap \\bigoplus \\bigotimes \\bigwedge \\bigvee'));
/** Los que se escriben más grandes que una letra. */
export const isBig = (label: string): boolean => limited.has(label) || /^\\o?i{1,3}nt$/.test(label);
/** Los que llevan sus límites encima y debajo. */
export const hasLimits = (label: string): boolean => limited.has(label);
export const isOpening = (label: string): boolean => label === '(' || label === '[' || label === '\\{';

/** Trozos que ordenan la fórmula: no son un símbolo que se pueda señalar. */
const STRUCTURE: ReadonlySet<string> = new Set(['{', '}', '^', '_', '&', '\\\\', '\\frac', '\\begin', '\\end', '\\mathbb', '\\mathcal', '\\hat', '\\tilde', '\\vec', '\\dot', '\\ddot', '\\overline', '\\underline', '\\widehat', '\\widetilde']);
export const isSymbol = (label: string): boolean => !STRUCTURE.has(label);

/** Parejas con el mismo dibujo y distinto tamaño: la pequeña y la grande. */
const cased = new Map(list('c o s u v w x z k p').map((letter) => [letter, letter.toUpperCase()]));
export const smallOf = (label: string): string | undefined => (cased.has(label) ? label : [...cased].find(([, large]) => large === label)?.[0]);
export const largeOf = (small: string): string => cased.get(small)!;

/** Funciones que llevan lo suyo debajo: el límite cuando n tiende a algo, el máximo en x. */
export const goesBelow = (name: string): boolean => ['lim', 'max', 'min', 'sup', 'inf'].includes(name);
export const FUNCTIONS = list('arcsin arccos arctan sinh cosh tanh sin cos tan cot sec csc log exp lim max min sup inf det dim ker arg gcd deg ln sen');
/** Cómo se escribe en LaTeX el nombre de una función. «sen» no existe allí. */
export const commandOf = (name: string): string => (name === 'sen' ? '\\operatorname{sen}' : `\\${name}`);

const shown = new Map(Object.entries({
  '-': '−', '\\times': '×', '\\cdot': '·', '\\pm': '±', '\\mp': '∓', '\\div': '÷', '\\le': '≤', '\\ge': '≥', '\\ne': '≠', '\\approx': '≈', '\\sim': '∼', '\\simeq': '≃', '\\equiv': '≡', '\\cong': '≅',
  '\\rightarrow': '→', '\\leftarrow': '←', '\\Rightarrow': '⇒', '\\Leftrightarrow': '⇔', '\\leftrightarrow': '↔', '\\mapsto': '↦', '\\in': '∈', '\\notin': '∉', '\\ni': '∋', '\\subset': '⊂', '\\supset': '⊃', '\\subseteq': '⊆', '\\supseteq': '⊇', '\\cup': '∪', '\\cap': '∩',
  '\\infty': '∞', '\\partial': '∂', '\\nabla': '∇', '\\int': '∫', '\\iint': '∬', '\\iiint': '∭', '\\oint': '∮', '\\sum': '∑', '\\prod': '∏', '\\sqrt': '√', '\\forall': '∀', '\\exists': '∃', '\\emptyset': '∅', '\\circ': '∘', '\\bullet': '•', '\\prime': '′', '\\langle': '⟨', '\\rangle': '⟩', '\\{': '{', '\\}': '}', '\\frac': '−', '\\overline': '−',
  '\\alpha': 'α', '\\beta': 'β', '\\gamma': 'γ', '\\delta': 'δ', '\\epsilon': 'ϵ', '\\varepsilon': 'ε', '\\zeta': 'ζ', '\\eta': 'η', '\\theta': 'θ', '\\vartheta': 'ϑ', '\\iota': 'ι', '\\kappa': 'κ', '\\lambda': 'λ', '\\mu': 'μ', '\\nu': 'ν', '\\xi': 'ξ', '\\pi': 'π', '\\rho': 'ρ', '\\sigma': 'σ', '\\tau': 'τ', '\\upsilon': 'υ', '\\phi': 'ϕ', '\\varphi': 'φ', '\\chi': 'χ', '\\psi': 'ψ', '\\omega': 'ω',
  '\\Gamma': 'Γ', '\\Delta': 'Δ', '\\triangle': '△', '\\Theta': 'Θ', '\\Lambda': 'Λ', '\\Xi': 'Ξ', '\\Pi': 'Π', '\\Sigma': 'Σ', '\\Phi': 'Φ', '\\Psi': 'Ψ', '\\Omega': 'Ω', '\\hbar': 'ℏ', '\\wedge': '∧', '\\vee': '∨', '\\neg': '¬', '\\oplus': '⊕', '\\otimes': '⊗', '\\perp': '⊥', '\\propto': '∝', '\\ll': '≪', '\\gg': '≫', '\\dagger': '†', '\\aleph': 'ℵ', '\\|': '‖', '\\backslash': '∖', '\\_': '_', '\\angle': '∠', '\\bigcirc': '◯', '\\vdots': '⋮', '\\top': '⊤',
  '\\lfloor': '⌊', '\\rfloor': '⌋', '\\lceil': '⌈', '\\rceil': '⌉', '\\odot': '⊙', '\\ominus': '⊖', '\\subsetneq': '⊊', '\\triangleq': '≜',
  '\\iff': '⟺', '\\longrightarrow': '⟶', '\\hookrightarrow': '↪', '\\rightleftharpoons': '⇌', '\\vdash': '⊢', '\\models': '⊨', '\\Vdash': '⊩',
  '\\bigcup': '⋃', '\\bigcap': '⋂', '\\bigoplus': '⨁', '\\bigotimes': '⨂', '\\bigwedge': '⋀', '\\bigvee': '⋁', '\\varpi': 'ϖ', '\\varsigma': 'ς', '\\Upsilon': 'Υ', '\\%': '%', '\\&': '&', '\\#': '#',
}));
const doubled: Readonly<Record<string, string>> = { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' };
const spread = (base: number, letter: string): string => String.fromCodePoint(base + letter.charCodeAt(0) - 65);

/** El símbolo tal como se lee. Sin equivalente, su nombre. */
export function textOf(label: string): string {
  const [, set, letter] = /^\\(mathbb|mathcal)\{([A-Z])\}$/.exec(label) ?? [];
  if (set === 'mathbb') return doubled[letter!] ?? spread(0x1d538, letter!);
  return shown.get(label) ?? label.replace(/^\\/, '');
}
