/** Fórmulas compuestas como en un libro. El aspecto está en `math.css`. */

/** Una forma con sus partes, o un texto. No sabe de HTML: así se prueba sin navegador. `from` y `to` dicen de qué parte del original sale. */
export type Box = { readonly from: number; readonly to: number } & (
  | { readonly kind: 'text' | 'upright' | 'big'; readonly text: string }
  | { readonly kind: 'row' | 'fraction' | 'power' | 'index' | 'scripts' | 'limits' | 'root' | 'cube-root' | 'over' | 'accent' | 'table' | 'cells' | 'hole'; readonly parts: readonly Box[] }
);

const isOperator = (part: Box | undefined): boolean => part?.kind === 'text' && /^[+−=·×÷±∓<>≤≥≠≈∼≃≡≅→←⇒⇔↔↦∈∉∋⊂⊃⊆⊇∪∩∧∨⊕⊗∝≪≫]$/.test(part.text);
/** Un más o un menos que no une dos cosas: abre la fila o va tras otro signo o un paréntesis. */
function isSign(parts: readonly Box[], at: number): boolean {
  const part = parts[at]!, before = parts[at - 1];
  return part.kind === 'text' && /^[+−±∓]$/.test(part.text) && (!before || isOperator(before) || (before.kind === 'text' && /^[([{,]$/.test(before.text)));
}

/** Dibuja una fórmula con HTML corriente: MathML depende de que el sistema tenga una fuente matemática. */
export function draw(box: Box): HTMLElement {
  const element = document.createElement('span');
  element.className = `math-${box.kind}`;
  Object.assign(element.dataset, { from: box.from, to: box.to });
  if (!('parts' in box)) {
    element.textContent = box.text;
    if (box.kind === 'big') element.dataset['sign'] = box.text;
    if (box.kind === 'text' && /^[a-z]$/i.test(box.text)) element.classList.add('math-variable');
    if (/^[α-ωϵϕϑ]$/.test(box.text)) element.classList.add('math-greek');
    return element;
  }
  box.parts.forEach((part, i) => {
    const child = document.createElement('span');
    child.append(draw(part));
    // El signo de −x va pegado; el de 2 − x, no.
    if (isOperator(part) && box.parts.length > 2 && !isSign(box.parts, i)) child.className = 'math-operator';
    element.append(child);
  });
  if (box.kind === 'accent') element.dataset['sign'] = element.lastElementChild!.textContent!;
  if (box.kind === 'scripts') {
    // El exponente y el subíndice van uno sobre otro, en la misma columna.
    const pair = document.createElement('span');
    pair.className = 'math-pair';
    pair.append(element.children[1]!, element.children[2]!);
    element.append(pair);
  }
  return element;
}

const PAIRS: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}', '⟨': '⟩' };
/** Desde cuántas letras de alto crecen los paréntesis. */
const TALL = 1.5;

/** El símbolo de una parte, sin sus exponentes: en `(a)²` el paréntesis es la base de una potencia. */
function baseOf(part: Element): HTMLElement {
  let element = part.firstElementChild as HTMLElement;
  while (element.matches('.math-power, .math-index, .math-scripts')) element = element.firstElementChild!.firstElementChild as HTMLElement;
  return element;
}

/** Estira los paréntesis hasta cubrir lo que encierran. Hay que llamarlo con la fórmula ya en la página, que es cuando mide algo. */
export function growFences(root: HTMLElement): void {
  for (const row of root.querySelectorAll('.math-row')) {
    const parts = [...row.children];
    const open: { fence: HTMLElement; at: number }[] = [];
    parts.forEach((part, at) => {
      const fence = baseOf(part), text = fence.textContent ?? '';
      if (text in PAIRS) open.push({ fence, at });
      const from = open.findLastIndex((other) => PAIRS[other.fence.textContent!] === text);
      if (from < 0) return;
      const start = open[from]!;
      open.length = from;
      const inside = parts.slice(start.at + 1, at).map((element) => element.firstElementChild!.getBoundingClientRect());
      const letter = parseFloat(getComputedStyle(row).fontSize);
      const height = (Math.max(...inside.map((box) => box.bottom)) - Math.min(...inside.map((box) => box.top))) / letter;
      if (height < TALL) return;
      for (const element of [start.fence, fence]) Object.assign(element.style, { display: 'inline-block', transform: `scaleY(${(height / 1.05).toFixed(2)})` });
      const power = part.querySelector<HTMLElement>(':scope > .math-power > span + span');
      if (power) power.style.verticalAlign = `${(height / 2 / 0.7).toFixed(2)}em`;
    });
  }
}
