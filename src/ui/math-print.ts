/**
 * Una fórmula lista para pintarla en un lienzo, a cualquier tamaño. El navegador la compone una vez con HTML (`math.ts`) y de ahí
 * se copia dónde cae cada letra, raya y signo. Todo en tamaños de letra: 1 es lo que mide la fuente.
 */
import { draw, settle, type Box } from './math';

type Shape = { readonly path: Path2D; readonly line: number };
type Mark =
  | { readonly kind: 'text'; readonly text: string; readonly font: string; readonly size: number; readonly x: number; readonly y: number; readonly sx: number; readonly sy: number }
  | { readonly kind: 'bar'; readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly turn: number }
  | { readonly kind: 'shape'; readonly shapes: readonly Shape[]; readonly x: number; readonly y: number; readonly sx: number; readonly sy: number };
export interface Print { readonly width: number; readonly height: number; readonly marks: readonly Mark[] }

/** Se compone en grande: el navegador redondea a fracciones de píxel. */
const EM = 100;
const signs = new Map<string, { width: number; height: number; shapes: Shape[] }>();

/** Las formas de un signo grande, del SVG que lleva en `math.css`. */
function signOf(url: string): { width: number; height: number; shapes: Shape[] } | undefined {
  const known = signs.get(url), source = /url\(["']?data:image\/svg\+xml,(.*?)["']?\)$/s.exec(url.trim())?.[1];
  if (known || !source) return known;
  const svg = new DOMParser().parseFromString(decodeURIComponent(source), 'image/svg+xml').documentElement;
  const [, , width = 100, height = 100] = (svg.getAttribute('viewBox') ?? '').split(' ').map(Number);
  const number = (node: Element, name: string): number => Number(node.getAttribute(name) ?? 0);
  const shapes = [...svg.querySelectorAll('path, circle, ellipse')].map((node): Shape => {
    const own = new Path2D(node.getAttribute('d') ?? undefined), path = new Path2D();
    if (node.tagName !== 'path') own.ellipse(number(node, 'cx'), number(node, 'cy'), number(node, 'rx') || number(node, 'r'), number(node, 'ry') || number(node, 'r'), 0, 0, 2 * Math.PI);
    path.addPath(own, new DOMMatrix([1, 0, 0, 1, Number(/translate\((-?[\d.]+)/.exec(node.parentElement?.getAttribute('transform') ?? '')?.[1] ?? 0), 0]));
    return { path, line: node.getAttribute('stroke') ? number(node, 'stroke-width') : 0 };
  });
  const sign = { width, height, shapes };
  signs.set(url, sign);
  return sign;
}

/** El hueco de la raíz, recortado como en `math.css`. */
function hookOf(clip: string): Path2D {
  const path = new Path2D();
  for (const [, x, y] of clip.matchAll(/(-?[\d.]+)(?:%|px)?\s+(-?[\d.]+)(?:%|px)?(?:,|\))/g)) path.lineTo(Number(x) / 100, Number(y) / 100);
  path.closePath();
  return path;
}

/** Dónde está la línea base de un texto. */
function baseOf(element: HTMLElement): number {
  const mark = document.createElement('span');
  mark.style.cssText = 'display:inline-block;width:0;height:0';
  element.append(mark);
  const { bottom } = mark.getBoundingClientRect();
  mark.remove();
  return bottom;
}

export function printOf(box: Box): Print {
  const root = document.createElement('div'), marks: Mark[] = [];
  root.className = 'math math-display';
  root.style.cssText = `position:fixed;left:0;top:0;visibility:hidden;font-size:${EM}px;padding:0`;
  root.append(draw(box));
  document.body.append(root);
  settle(root);
  const { left, top, width, height } = root.getBoundingClientRect(), x = (value: number): number => (value - left) / EM, y = (value: number): number => (value - top) / EM;
  for (const element of root.querySelectorAll<HTMLElement>('*')) {
    const style = getComputedStyle(element), rect = element.getBoundingClientRect(), size = parseFloat(style.fontSize);
    if (element.matches('.math-text, .math-upright')) {
      const { a, d } = new DOMMatrix(style.transform === 'none' ? '' : style.transform);
      const shift = parseFloat(style.paddingLeft) || 0;
      marks.push({ kind: 'text', text: element.textContent!, font: `${style.fontStyle} ${style.fontWeight} ${EM}px ${style.fontFamily}`, size: size / EM, x: x(rect.left + shift), y: y(baseOf(element)), sx: a, sy: d });
    }
    if (element.matches('.math-big')) {
      const sign = signOf(style.getPropertyValue('--sign'));
      if (sign) marks.push({ kind: 'shape', shapes: sign.shapes, x: x(rect.left), y: y(rect.top), sx: rect.width / EM / sign.width, sy: rect.height / EM / sign.height });
    }
    if (element.matches('.math-root')) {
      const hook = getComputedStyle(element, '::before'), line = getComputedStyle(element, '::after'), thick = parseFloat(line.borderTopWidth);
      marks.push({ kind: 'shape', shapes: [{ path: hookOf(hook.clipPath), line: 0 }], x: x(rect.left), y: y(rect.top), sx: parseFloat(hook.width) / EM, sy: rect.height / EM });
      marks.push({ kind: 'bar', x: x(rect.left + parseFloat(line.left)), y: y(rect.top), width: (rect.width - parseFloat(line.left)) / EM, height: thick / EM, turn: 0 });
    }
    if (element.matches('.math-struck')) {
      const line = getComputedStyle(element, '::after'), thick = parseFloat(line.width), tall = parseFloat(line.height);
      marks.push({ kind: 'bar', x: x((rect.left + rect.right) / 2 - thick / 2), y: y((rect.top + rect.bottom) / 2 - tall / 2 + 0.04 * size), width: thick / EM, height: tall / EM, turn: (24 * Math.PI) / 180 });
    }
    if (element.matches('.math-hole')) continue;
    const over = parseFloat(style.borderTopWidth), under = parseFloat(style.borderBottomWidth);
    if (over > 0) marks.push({ kind: 'bar', x: x(rect.left), y: y(rect.top), width: rect.width / EM, height: over / EM, turn: 0 });
    if (under > 0) marks.push({ kind: 'bar', x: x(rect.left), y: y(rect.bottom - under), width: rect.width / EM, height: under / EM, turn: 0 });
  }
  root.remove();
  return { width: width / EM, height: height / EM, marks };
}

/** La pinta con ese tamaño de letra, del color que tenga puesto el lápiz. */
export function paintPrint(pen: CanvasRenderingContext2D, { marks }: Print, left: number, top: number, size: number): void {
  pen.save();
  pen.translate(left, top);
  pen.scale(size, size);
  pen.strokeStyle = pen.fillStyle;
  pen.textBaseline = 'alphabetic';
  for (const mark of marks) {
    pen.save();
    pen.translate(mark.x, mark.y);
    if (mark.kind === 'text') {
      pen.scale((mark.sx * mark.size) / EM, (mark.sy * mark.size) / EM);
      pen.font = mark.font;
      pen.fillText(mark.text, 0, 0);
    } else if (mark.kind === 'bar') {
      if (mark.turn) { pen.translate(mark.width / 2, mark.height / 2); pen.rotate(mark.turn); pen.translate(-mark.width / 2, -mark.height / 2); }
      pen.fillRect(0, 0, mark.width, mark.height);
    } else {
      pen.scale(mark.sx, mark.sy);
      for (const { path, line } of mark.shapes) {
        if (line) { pen.lineWidth = line; pen.lineCap = 'round'; pen.lineJoin = 'round'; pen.stroke(path); } else pen.fill(path);
      }
    }
    pen.restore();
  }
  pen.restore();
}
