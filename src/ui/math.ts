/** Fórmulas compuestas como en un libro. El aspecto está en `math.css`. */

/** Una forma con sus partes, o un texto. No sabe de HTML: así se prueba sin navegador. `from` y `to` dicen de qué parte del original sale. */
export type Box = { readonly from: number; readonly to: number } & (
  | { readonly kind: 'text' | 'upright' | 'big'; readonly text: string }
  | { readonly kind: 'row' | 'fraction' | 'power' | 'index' | 'scripts' | 'limits' | 'root' | 'cube-root' | 'over' | 'under' | 'accent' | 'table' | 'cells' | 'hole'; readonly parts: readonly Box[] }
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

/** Estira los paréntesis hasta cubrir lo que encierran. */
function growFences(root: HTMLElement): void {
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

/** Hueco mínimo entre el remate de una cursiva y el borde de lo que tiene al lado. */
const AIR = 0.05;
/** Se mide en grande: el navegador redondea a píxeles enteros. */
const PROBE = 200;
const isItalic = (element: Element | null | undefined): boolean => element?.matches('.math-variable, .math-greek') ?? false;

/** Una cursiva se inclina sobre lo que la sigue, y su cola, sobre lo de antes. Se le añade el hueco que falte, medido en la fuente que haya. */
function spaceItalics(root: HTMLElement): void {
  const pen = document.createElement('canvas').getContext('2d');
  if (!pen) return;
  for (const letter of root.querySelectorAll<HTMLElement>('.math-variable, .math-greek')) {
    const part = letter.parentElement!;
    pen.font = `italic ${PROBE}px ${getComputedStyle(letter).fontFamily}`;
    const { width, actualBoundingBoxLeft, actualBoundingBoxRight } = pen.measureText(letter.textContent!);
    const next = part.nextElementSibling, before = part.previousElementSibling;
    // Entre dos cursivas no hace falta: se inclinan igual. Un subíndice se mete debajo del remate.
    const touches = (other: Element | null): boolean => other !== null && !other.matches('.math-operator') && !isItalic(baseOf(other));
    const lacking = (beyond: number): string => `${Math.max(beyond / PROBE + AIR, 0).toFixed(3)}em`;
    if (touches(next) && !part.parentElement!.matches('.math-index, .math-scripts')) letter.style.marginRight = lacking(actualBoundingBoxRight - width);
    if (touches(before)) letter.style.marginLeft = lacking(actualBoundingBoxLeft);
  }
}

/** Hueco entre una letra y su acento. */
const ACCENT = 0.08;

/** Dónde está la línea base de un texto en la ventana. */
function baselineOf(element: HTMLElement): number {
  const mark = document.createElement('span');
  mark.style.cssText = 'display:inline-block;width:0;height:0';
  element.append(mark);
  const { bottom } = mark.getBoundingClientRect();
  mark.remove();
  return bottom;
}

/** Baja o sube cada acento hasta dejarlo cerca de su letra: una x es mucho más baja que una b. */
function placeAccents(root: HTMLElement): void {
  const pen = document.createElement('canvas').getContext('2d');
  if (!pen) return;
  const ink = (element: HTMLElement): { size: number; baseline: number; ascent: number; descent: number } => {
    const { fontStyle, fontSize, fontFamily } = getComputedStyle(element);
    pen.font = `${fontStyle} ${PROBE}px ${fontFamily}`;
    const { actualBoundingBoxAscent, actualBoundingBoxDescent } = pen.measureText(element.textContent!);
    const size = parseFloat(fontSize);
    return { size, baseline: baselineOf(element), ascent: (actualBoundingBoxAscent / PROBE) * size, descent: (actualBoundingBoxDescent / PROBE) * size };
  };
  for (const accent of root.querySelectorAll('.math-accent')) {
    const [base, mark] = [...accent.children] as [HTMLElement, HTMLElement];
    const letters = [...base.querySelectorAll<HTMLElement>('.math-text, .math-upright')];
    if (!letters.length || base.querySelector('.math-fraction, .math-root, .math-table')) continue;
    const top = Math.min(...letters.map(ink).map(({ baseline, ascent }) => baseline - ascent));
    const { size, baseline, descent } = ink(mark.firstElementChild as HTMLElement);
    mark.style.translate = `0 ${((top - ACCENT * size - baseline - descent) / size).toFixed(3)}em`;
  }
}

/** Últimos retoques, con la fórmula ya en la página: dependen de lo que mida cada letra. */
export function settle(root: HTMLElement): void {
  spaceItalics(root);
  growFences(root);
  placeAccents(root);
}
