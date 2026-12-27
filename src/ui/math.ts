/** Fórmulas compuestas como en un libro. El aspecto está en `math.css`. */

/** Una forma con sus partes, o un texto. No sabe de HTML: así se prueba sin navegador. `from` y `to` dicen de qué parte del original sale. */
export type Box = { readonly from: number; readonly to: number } & (
  | { readonly kind: 'text' | 'upright' | 'big'; readonly text: string }
  | { readonly kind: 'row' | 'fraction' | 'power' | 'index' | 'scripts' | 'limits' | 'name' | 'named' | 'root' | 'cube-root' | 'over' | 'under' | 'accent' | 'table' | 'cells' | 'hole'; readonly parts: readonly Box[] }
);

const isOperator = (part: Box | undefined): boolean => part?.kind === 'text' && /^[+−=·×÷±∓<>≤≥≠≈∼≃≡≅→←⇒⇔↔↦∈∉∋⊂⊃⊆⊇⊊∪∩∧∨⊕⊖⊗⊙∝≪≫≜⟺⟶↪⇌⊢⊨⊩]\u0338?$/.test(part.text);
/** Un más o un menos que no une dos cosas: abre la fila o va tras otro signo o un paréntesis. */
function isSign(parts: readonly Box[], at: number): boolean {
  const part = parts[at]!, before = parts[at - 1];
  return part.kind === 'text' && /^[+−±∓]$/.test(part.text) && (!before || isOperator(before) || (before.kind === 'text' && /^[([{,]$/.test(before.text)));
}

/** Lo primero que se ve de una parte, sin sus exponentes ni lo que lleve debajo. */
const headOf = (part: Box): Box => ('parts' in part && ['power', 'index', 'scripts', 'named'].includes(part.kind) ? headOf(part.parts[0]!) : part);
/** Entre el nombre de una función y lo que tiene al lado va un hueco: sin x, 2 sin x. Con paréntesis o signos, no hace falta. */
function isApart(part: Box, before: Box | undefined): boolean {
  if (!before || isOperator(part) || isOperator(before)) return false;
  const [head, last] = [headOf(part), headOf(before)];
  const opens = (box: Box): boolean => box.kind === 'text' && /^[([{|]$/.test(box.text);
  const closes = (box: Box): boolean => box.kind === 'text' && /^[)\]}|,]$/.test(box.text);
  return (last.kind === 'name' && !opens(head) && !closes(head)) || (head.kind === 'name' && !opens(last));
}

/** Una coma que separa cosas. La de 3,14 no: va entre dos cifras. */
function isComma(parts: readonly Box[], at: number): boolean {
  const textAt = (i: number): string => { const part = parts[i]; return part?.kind === 'text' ? part.text : ''; };
  return textAt(at) === ',' && at < parts.length - 1 && !(/\d$/.test(textAt(at - 1)) && /^\d/.test(textAt(at + 1)));
}

/** Dibuja una fórmula con HTML corriente: MathML depende de que el sistema tenga una fuente matemática. */
export function draw(box: Box): HTMLElement {
  const element = document.createElement('span');
  element.className = `math-${box.kind}`;
  Object.assign(element.dataset, { from: box.from, to: box.to });
  if (!('parts' in box)) {
    // La raya que tacha un signo la pone el CSS: pocas fuentes la centran.
    const struck = box.text === '≠' ? '=' : /^(.)\u0338$/.exec(box.text)?.[1];
    element.textContent = struck ?? box.text;
    if (struck) element.classList.add('math-struck');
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
    if (box.kind === 'row' && isApart(part, box.parts[i - 1])) child.classList.add('math-apart');
    if (isComma(box.parts, i)) child.classList.add('math-comma');
    if (box.kind === 'power' && i === 1 && /^′+$/.test(child.textContent!)) child.className = 'math-prime';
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

const PAIRS: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}', '⟨': '⟩', '⌊': '⌋', '⌈': '⌉', '|': '|', '‖': '‖' };
/** Desde cuántas letras de alto crecen los paréntesis. */
const TALL = 1.5;

/** El símbolo de una parte, sin sus exponentes: en `(a)²` el paréntesis es la base de una potencia. */
function baseOf(part: Element): HTMLElement {
  let element = part.firstElementChild as HTMLElement;
  while (element.matches('.math-power, .math-index, .math-scripts')) element = element.firstElementChild!.firstElementChild as HTMLElement;
  return element;
}

/** La barra de «evaluado en»: mide lo que tiene delante, y sus valores van en sus extremos. */
function growBar(bar: HTMLElement, scripts: HTMLElement, before: Element, letter: number): void {
  const height = before.firstElementChild!.getBoundingClientRect().height / letter;
  if (height < TALL) return;
  Object.assign(bar.style, { display: 'inline-block', transform: `scaleY(${(height / 1.05).toFixed(2)})` });
  if (scripts.matches('.math-pair')) Object.assign(scripts.style, { justifyContent: 'space-between', height: `${(height / 0.7).toFixed(2)}em`, verticalAlign: 'middle' });
  else scripts.style.verticalAlign = `${(-(height / 2 - 0.35) / 0.7).toFixed(2)}em`;
}

/** Estira los paréntesis hasta cubrir lo que encierran. */
function growFences(root: HTMLElement): void {
  for (const row of root.querySelectorAll('.math-row')) {
    const parts = [...row.children];
    const open: { fence: HTMLElement; at: number }[] = [];
    parts.forEach((part, at) => {
      const fence = baseOf(part), text = fence.textContent ?? '';
      const scripts = part.querySelector<HTMLElement>(':scope > .math-index > span + span, :scope > .math-scripts > .math-pair');
      if (text === '|' && scripts && at > 0) return growBar(fence, scripts, parts[at - 1]!, parseFloat(getComputedStyle(row).fontSize));
      const from = open.findLastIndex((other) => PAIRS[other.fence.textContent!] === text);
      // Una barra abre si no hay otra abierta; si la hay, la cierra.
      if (from < 0) {
        if (text in PAIRS) open.push({ fence, at });
        return;
      }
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
    // Lo anterior puede acabar en un subíndice: entonces es él quien queda al lado.
    const scripted = before?.firstElementChild?.matches('.math-power, .math-index, .math-scripts');
    if (touches(before) || scripted) letter.style.marginLeft = lacking(actualBoundingBoxLeft);
  }
}

/** Hueco entre una letra y su acento. */
const ACCENT = 0.08;
/** Cuánto se inclina una cursiva: lo que se va a la derecha por cada unidad que sube. */
const SLANT = 0.2;

/** Dónde está la línea base de un texto en la ventana. */
function baselineOf(element: HTMLElement): number {
  const mark = document.createElement('span');
  mark.style.cssText = 'display:inline-block;width:0;height:0';
  element.append(mark);
  const { bottom } = mark.getBoundingClientRect();
  mark.remove();
  return bottom;
}

/** Deja cada acento cerca de su letra, que puede ser baja o alta, y centrado sobre lo de arriba: en cursiva, algo a la derecha. */
function placeAccents(root: HTMLElement): void {
  const pen = document.createElement('canvas').getContext('2d');
  if (!pen) return;
  const ink = (element: HTMLElement): { size: number; baseline: number; ascent: number; descent: number; left: number; right: number } => {
    const { fontStyle, fontSize, fontFamily } = getComputedStyle(element);
    pen.font = `${fontStyle} ${PROBE}px ${fontFamily}`;
    const { actualBoundingBoxAscent, actualBoundingBoxDescent, actualBoundingBoxLeft, actualBoundingBoxRight } = pen.measureText(element.textContent!);
    const size = parseFloat(fontSize), unit = size / PROBE, { left } = element.getBoundingClientRect();
    return { size, baseline: baselineOf(element), ascent: actualBoundingBoxAscent * unit, descent: actualBoundingBoxDescent * unit, left: left - actualBoundingBoxLeft * unit, right: left + actualBoundingBoxRight * unit };
  };
  for (const accent of root.querySelectorAll('.math-accent')) {
    const [base, mark] = [...accent.children] as [HTMLElement, HTMLElement];
    const letters = [...base.querySelectorAll<HTMLElement>('.math-text, .math-upright')];
    if (!letters.length || base.querySelector('.math-fraction, .math-root, .math-table')) continue;
    const inks = letters.map(ink);
    const top = Math.min(...inks.map(({ baseline, ascent }) => baseline - ascent));
    const lean = letters.length === 1 && isItalic(letters[0]) ? (inks[0]!.ascent * SLANT) / 2 : 0;
    const middle = (Math.min(...inks.map(({ left }) => left)) + Math.max(...inks.map(({ right }) => right))) / 2 + lean;
    const sign = mark.firstElementChild as HTMLElement;
    const { size, baseline, descent, left, right } = ink(sign);
    // Sobre varias letras, el acento se estira hasta cubrirlas.
    const wide = Math.max(...inks.map((letter) => letter.right)) - Math.min(...inks.map((letter) => letter.left));
    if (letters.length > 1 && wide > right - left) Object.assign(sign.style, { display: 'inline-block', transform: `scaleX(${(wide / (right - left)).toFixed(2)})` });
    mark.style.translate = `${((middle - (left + right) / 2) / size).toFixed(3)}em ${((top - ACCENT * size - baseline - descent) / size).toFixed(3)}em`;
  }
}

/** Últimos retoques, con la fórmula ya en la página: dependen de lo que mida cada letra. */
export function settle(root: HTMLElement): void {
  spaceItalics(root);
  growFences(root);
  placeAccents(root);
}
