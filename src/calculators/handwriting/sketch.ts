/** Dibuja la tinta. Lo ya escrito va en una capa y el trazo a medias en otra: así escribir cuesta lo mismo con la hoja llena. */
import { getStroke } from 'perfect-freehand';
import type { Dispose } from '@/core/contracts';
import { paintPrint, type Print } from '@/ui/math-print';
import { frameOf, heightOf, widthOf, type Frame, type Nib, type Stroke } from './ink';
import { detailsOf, frameOfFigure, LEADING, linesOfFigure, planesOf, type Figure } from './figures';
import { linesOf, marginOf, type Paper } from './paper';
import type { Plane } from './plane';
import type { Change } from './transform';
import { meets, seen, type View } from './view';

/** El borde de un trazo de grosor variable: x0, y0, x1, y1… */
export function outlineOf(stroke: Stroke, { size, force }: Nib, done: boolean): number[] {
  const points: [number, number, number][] = [];
  for (let i = 0; i < stroke.length / 2; i++) {
    const point: [number, number, number] = [stroke[i * 2]!, stroke[i * 2 + 1]!, force?.[i] ?? 0.5], before = points.at(-1);
    // En una recta larga solo se guardan las puntas: sin puntos por medio, el borde se cruzaría.
    const steps = before ? Math.min(Math.ceil(Math.hypot(point[0] - before[0], point[1] - before[1]) / size), 400) : 1;
    for (let k = 1; k < steps; k++) points.push(point.map((value, axis) => before![axis]! + ((value - before![axis]!) * k) / steps) as [number, number, number]);
    points.push(point);
  }
  // El temblor ya se quitó al escribir (`pen.ts`): aquí `streamline` recortaría las esquinas.
  return getStroke(points, { size, thinning: 0.45, smoothing: 0.5, streamline: 0, simulatePressure: false, last: done }).flat();
}

/** El borde como curva: cada punto tira de ella, y pasa por el medio de cada dos. */
function pathOf(outline: readonly number[]): Path2D {
  const path = new Path2D(), count = outline.length / 2;
  if (count < 3) return path;
  const at = (i: number): [number, number] => [outline[(i % count) * 2]!, outline[(i % count) * 2 + 1]!];
  for (let i = 0; i < count; i++) {
    const [ax, ay] = at(i), [bx, by] = at(i + 1), [cx, cy] = at(i + 2);
    if (i === 0) path.moveTo((ax + bx) / 2, (ay + by) / 2);
    path.quadraticCurveTo(bx, by, (bx + cx) / 2, (by + cy) / 2);
  }
  path.closePath();
  return path;
}

/** Una fórmula en limpio, con su sitio y su tamaño de letra; sus trazos no se pintan. */
export interface Typeset { readonly print: Print; readonly x: number; readonly y: number; readonly size: number; readonly strokes: readonly number[] }
/** Lo escrito en una capa. */
export interface Inked { readonly strokes: readonly Stroke[]; readonly nibs: readonly (Nib | null)[]; readonly clean: readonly Typeset[]; readonly figures?: readonly Figure[] | undefined }
export interface Sheet extends Inked {
  /** Las demás capas a la vista, de abajo arriba. */
  readonly under: readonly Inked[];
  readonly over: readonly Inked[];
  readonly view: View;
  /** Trazos que se están borrando. */
  readonly fading: ReadonlySet<number>;
  readonly paper: Paper;
  /** La expresión con la que se está trabajando, si hay varias. */
  readonly marked: Frame | null;
  /** Dónde está cada trazo de la expresión que se ajusta. */
  readonly loose: readonly Frame[];
  /** Lo seleccionado, y cómo va quedando mientras se arrastra: los trazos, cambiados; cada figura, ya hecha. */
  readonly picked: { readonly strokes: ReadonlySet<number>; readonly figures: ReadonlyMap<Figure, Figure>; readonly change: Change; /** Su recuadro y sus asas, en unidades del papel. */ readonly box: Frame | null; readonly handles: readonly number[]; /** Si se lleva en el dedo, el recuadro que ocupaba. */ readonly lifted: Frame | null } | null;
}
export interface Sketch {
  /** Vuelve a pintar lo escrito. */
  redraw(): void;
  /** Un lazo a medias, en píxeles de pantalla. */
  lasso(loop: Stroke | null): void;
  /** Una figura a medias, en unidades del papel. */
  shape(figure: Figure | null): void;
  /** Un texto que se está cambiando en su campo: no se pinta debajo. */
  hide(figure: Figure | null): void;
  /** El trazo a medias, en píxeles de pantalla, o el sitio de la goma; null, nada. */
  live(what: { stroke: Stroke; nib: Nib; /** Con lupa y punta a la vista: hay un dedo encima. */ aid?: 'loupe' | 'offset' | undefined } | { x: number; y: number; reach: number } | null): void;
  /** Una imagen de esa parte del papel, con tantos píxeles por unidad. */
  picture(sheet: Omit<Sheet, 'view'>, frame: Frame, scale: number, type: 'image/png' | 'image/jpeg'): Promise<Blob>;
  dispose: Dispose;
}

const transform = (pen: CanvasRenderingContext2D, { x, y, wide, high, dx, dy }: Change): void => pen.transform(wide, 0, 0, high, x - x * wide + dx, y - y * high + dy);
/** Radio de un asa, en píxeles. */
const HANDLE = 6;
const PLAIN: Nib = { size: 5 };
/** Diámetro de la lupa, lo que amplía y lo que sube sobre el dedo. */
const LOUPE = 128, GROWS = 1.6, RISE = 112;

export const fontOf = (size: number): string => `${size}px system-ui, sans-serif`;
const CLOSED: ReadonlySet<Figure['kind']> = new Set(['box', 'ellipse', 'diamond', 'bubble', 'triangle']);
/** Los bordes ya calculados de los trazos de dibujo. */
const drawings = new WeakMap<Figure, Path2D>();
/** Una figura, del color que tenga puesto el lápiz. */
function paintFigure(pen: CanvasRenderingContext2D, figure: Figure, planes: readonly Plane[]): void {
  if (figure.kind === 'text') {
    pen.font = fontOf(figure.size);
    pen.textBaseline = 'alphabetic';
    figure.text.split('\n').forEach((line, i) => pen.fillText(line, figure.x, figure.y + figure.size * (LEADING * i + 1)));
    return;
  }
  if (figure.kind === 'free') {
    let path = drawings.get(figure);
    if (!path) drawings.set(figure, path = pathOf(outlineOf(figure.points, figure, true)));
    return pen.fill(path);
  }
  Object.assign(pen, { strokeStyle: pen.fillStyle, lineWidth: figure.size, lineCap: 'round', lineJoin: 'round' });
  const trace = (line: Stroke, closed: boolean): void => {
    pen.beginPath();
    for (let i = 0; i < line.length; i += 2) pen.lineTo(line[i]!, line[i + 1]!);
    if (closed) pen.closePath();
    pen.stroke();
  };
  const { thin, faint, labels } = detailsOf(figure, planes), alpha = pen.globalAlpha;
  Object.assign(pen, { lineWidth: figure.size * 0.3, globalAlpha: alpha * 0.35 });
  for (const line of faint) trace(line, false);
  Object.assign(pen, { lineWidth: figure.size * 0.5, globalAlpha: alpha });
  for (const line of thin) trace(line, false);
  pen.lineWidth = figure.size;
  for (const line of linesOfFigure(figure)) trace(line, CLOSED.has(figure.kind));
  Object.assign(pen, { textAlign: 'center', textBaseline: 'middle' });
  for (const { text, x, y, size, slanted } of labels) {
    pen.font = slanted ? `italic ${size}px 'Noto Serif', serif` : fontOf(size);
    pen.fillText(text, x, y);
  }
  pen.textAlign = 'start';
}

export function createSketch(host: HTMLElement, sheet: () => Sheet): Sketch {
  const layers = [0, 1].map(() => {
    const canvas = document.createElement('canvas');
    canvas.className = 'scene-canvas';
    host.append(canvas);
    return { canvas, pen: canvas.getContext('2d')! };
  });
  const [page, top] = layers as [typeof layers[0], typeof layers[0]];
  /** Los bordes ya calculados: un trazo no cambia, solo se añade o se quita. */
  const paths = new WeakMap<Stroke, { nib: Nib; frame: Frame; path: Path2D }>();
  const none: ReadonlySet<number> = new Set();
  let drafting: Figure | null = null, hidden: Figure | null = null;
  let current: Parameters<Sketch['live']>[0] = null, ring: Stroke | null = null, frame = 0, stale = true;

  function clear({ canvas, pen }: typeof page): void {
    const dense = window.devicePixelRatio || 1, width = Math.round(host.clientWidth * dense), height = Math.round(host.clientHeight * dense);
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, width, height);
    pen.setTransform(dense, 0, 0, dense, 0, 0);
    pen.fillStyle = getComputedStyle(host).color;
  }

  function paintPage(): void {
    clear(page);
    paintSheet(page.pen, sheet(), host.clientWidth, host.clientHeight);
  }

  /** Papel, tinta y fórmulas, en una pantalla o en una imagen. */
  function paintSheet(pen: CanvasRenderingContext2D, { view, fading, paper, marked, loose, picked, under, over, ...now }: Sheet, width: number, height: number): void {
    const visible = seen(view, width, height);
    pen.strokeStyle = getComputedStyle(host).getPropertyValue('--rule');
    pen.lineWidth = 1;
    pen.beginPath();
    for (const [ax, ay, bx, by] of linesOf(paper, view, width, height)) { pen.moveTo(ax, ay); pen.lineTo(bx, by); }
    pen.stroke();
    if (paper.notebook) {
      const at = marginOf(paper, view);
      pen.globalAlpha = 1;
      pen.strokeStyle = getComputedStyle(host).getPropertyValue('--margin');
      pen.beginPath();
      pen.moveTo(at, 0);
      pen.lineTo(at, height);
      pen.stroke();
      pen.strokeStyle = pen.fillStyle;
    }
    pen.globalAlpha = 1;
    pen.scale(view.zoom, view.zoom);
    pen.translate(-view.x, -view.y);
    pen.strokeStyle = pen.fillStyle;
    if (marked) {
      const air = 10 / view.zoom;
      pen.globalAlpha = 0.45;
      pen.lineWidth = 1.5 / view.zoom;
      pen.setLineDash([5 / view.zoom, 5 / view.zoom]);
      pen.strokeRect(marked.left - air, marked.top - air, widthOf(marked) + 2 * air, heightOf(marked) + 2 * air);
      pen.setLineDash([]);
      pen.globalAlpha = 1;
    }
    for (const layer of under) paintInk(pen, layer, visible, none, null);
    if (picked?.lifted) paintLift(pen, picked.lifted, picked.change.dx, picked.change.dy, view.zoom);
    paintInk(pen, now, visible, fading, picked);
    for (const layer of over) paintInk(pen, layer, visible, none, null);
    if (loose.length) {
      const air = 3 / view.zoom;
      Object.assign(pen, { strokeStyle: getComputedStyle(host).getPropertyValue('--picked'), lineWidth: 1 / view.zoom, globalAlpha: 0.6 });
      for (const frame of loose) pen.strokeRect(frame.left - air, frame.top - air, widthOf(frame) + 2 * air, heightOf(frame) + 2 * air);
      pen.globalAlpha = 1;
    }
    if (picked?.box) paintBox(pen, picked.box, picked.handles, view.zoom);
  }

  /** El recuadro de lo seleccionado y las asas para cambiarlo. */
  function paintBox(pen: CanvasRenderingContext2D, box: Frame, handles: readonly number[], zoom: number): void {
    Object.assign(pen, { strokeStyle: getComputedStyle(host).getPropertyValue('--picked'), lineWidth: 1.5 / zoom });
    pen.setLineDash([5 / zoom, 5 / zoom]);
    pen.strokeRect(box.left, box.top, widthOf(box), heightOf(box));
    pen.setLineDash([]);
    pen.save();
    pen.fillStyle = getComputedStyle(host.parentElement!).backgroundColor;
    for (let i = 0; i < handles.length; i += 2) {
      pen.beginPath();
      pen.arc(handles[i]!, handles[i + 1]!, HANDLE / zoom, 0, 2 * Math.PI);
      pen.fill();
      pen.stroke();
    }
    pen.restore();
  }

  /** Una expresión levantada: su hueco, a trazos, y una hoja con sombra que sigue al dedo. */
  function paintLift(pen: CanvasRenderingContext2D, { left, top, right, bottom }: Frame, dx: number, dy: number, zoom: number): void {
    const air = 12 / zoom, box = [left - air, top - air, right - left + 2 * air, bottom - top + 2 * air] as const, colour = getComputedStyle(host).getPropertyValue('--picked');
    pen.save();
    Object.assign(pen, { strokeStyle: colour, lineWidth: 1.5 / zoom, globalAlpha: 0.5 });
    pen.setLineDash([6 / zoom, 5 / zoom]);
    pen.strokeRect(...box);
    pen.setLineDash([]);
    pen.translate(dx, dy);
    Object.assign(pen, { globalAlpha: 0.95, shadowColor: 'rgb(0 0 0 / 0.5)', shadowBlur: 24, shadowOffsetY: 8, fillStyle: getComputedStyle(host.parentElement!).backgroundColor });
    pen.fillRect(...box);
    Object.assign(pen, { globalAlpha: 1, shadowColor: 'transparent' });
    pen.strokeRect(...box);
    pen.restore();
  }
  function paintInk(pen: CanvasRenderingContext2D, { strokes, nibs, clean, figures = [] }: Inked, visible: Frame, fading: ReadonlySet<number>, picked: Sheet['picked']): void {
    const typeset = new Set(clean.flatMap((formula) => formula.strokes));
    const planes = planesOf(figures).map((plane) => (picked?.figures.get(plane) ?? plane) as Plane);
    for (const figure of figures) {
      const moved = picked?.figures.get(figure);
      if (figure === hidden || (!moved && !meets(frameOfFigure(figure), visible))) continue;
      pen.save();
      if (moved) pen.fillStyle = getComputedStyle(host).getPropertyValue('--picked');
      paintFigure(pen, moved ?? figure, planes);
      pen.restore();
    }
    const held = new Set<number>(); // los de fórmulas elegidas enteras: se mueven como se ven, en LaTeX
    for (const { print, x, y, size, strokes: own } of clean) {
      const moved = picked && own.every((i) => picked.strokes.has(i)) ? picked : null;
      if (moved) own.forEach((i) => held.add(i));
      if (!moved && !meets({ left: x, top: y, right: x + print.width * size, bottom: y + print.height * size }, visible)) continue;
      pen.save();
      if (moved) {
        transform(pen, moved.change);
        pen.fillStyle = getComputedStyle(host).getPropertyValue('--picked');
      }
      paintPrint(pen, print, x, y, size);
      pen.restore();
    }
    strokes.forEach((stroke, i) => {
      if (held.has(i) || (typeset.has(i) && !picked?.strokes.has(i))) return;
      const nib = nibs[i] ?? PLAIN;
      let kept = paths.get(stroke);
      if (kept?.nib !== nib) paths.set(stroke, kept = { nib, frame: frameOf([stroke]), path: pathOf(outlineOf(stroke, nib, true)) });
      const moved = picked?.strokes.has(i) ? picked : null;
      if (!moved && !meets(kept.frame, visible)) return; // el papel es enorme: lo que no se ve no se pinta
      pen.globalAlpha = fading.has(i) ? 0.25 : 1;
      if (moved) {
        pen.save();
        transform(pen, moved.change);
        pen.fillStyle = getComputedStyle(host).getPropertyValue('--picked');
      }
      pen.fill(kept.path);
      if (moved) pen.restore();
    });
    pen.globalAlpha = 1;
  }

  /** Con la tinta separada del dedo, dónde está la punta. */
  function tipMark(x: number, y: number): void {
    top.pen.beginPath();
    top.pen.arc(x, y, 9, 0, 2 * Math.PI);
    top.pen.strokeStyle = top.pen.fillStyle;
    top.pen.lineWidth = 1.5;
    top.pen.stroke();
  }

  /** Lo que tapa el dedo, ampliado y encima de él; pegado al borde de arriba, a un lado. */
  function loupe(x: number, y: number): void {
    const { pen } = top, dense = window.devicePixelRatio || 1, width = host.clientWidth, size = LOUPE / GROWS;
    const above = y - RISE - LOUPE / 2 >= 4, cx = Math.min(Math.max(above ? x : x + (x > width / 2 ? -RISE : RISE), LOUPE / 2 + 4), width - LOUPE / 2 - 4), cy = Math.max(above ? y - RISE : y, LOUPE / 2 + 4);
    const from = [(x - size / 2) * dense, (y - size / 2) * dense, size * dense, size * dense] as const, to = [cx - LOUPE / 2, cy - LOUPE / 2, LOUPE, LOUPE] as const;
    pen.save();
    pen.beginPath();
    pen.arc(cx, cy, LOUPE / 2, 0, 2 * Math.PI);
    pen.clip();
    const ink = pen.fillStyle;
    pen.fillStyle = getComputedStyle(host.parentElement!).backgroundColor;
    pen.fillRect(...to);
    pen.drawImage(page.canvas, ...from, ...to);
    // Lo que se está escribiendo, dibujado de nuevo: copiar la capa sobre sí misma traería también la lupa.
    pen.translate(cx - x * GROWS, cy - y * GROWS);
    pen.scale(GROWS, GROWS);
    pen.fillStyle = ink;
    if (current && 'stroke' in current) pen.fill(pathOf(outlineOf(current.stroke, current.nib, false)));
    pen.restore();
    pen.beginPath();
    pen.arc(cx, cy, LOUPE / 2, 0, 2 * Math.PI);
    pen.strokeStyle = ink;
    pen.globalAlpha = 0.5;
    pen.lineWidth = 1.5;
    pen.stroke();
    pen.globalAlpha = 1;
  }

  function paintTop(): void {
    clear(top);
    if (drafting) {
      const { view, figures = [] } = sheet();
      top.pen.save();
      top.pen.scale(view.zoom, view.zoom);
      top.pen.translate(-view.x, -view.y);
      paintFigure(top.pen, drafting, planesOf(figures));
      top.pen.restore();
    }
    if (ring) {
      top.pen.beginPath();
      for (let i = 0; i < ring.length; i += 2) top.pen.lineTo(ring[i]!, ring[i + 1]!);
      top.pen.closePath();
      top.pen.strokeStyle = top.pen.fillStyle;
      top.pen.lineWidth = 1.5;
      top.pen.setLineDash([6, 5]);
      top.pen.stroke();
      top.pen.globalAlpha = 0.08;
      top.pen.fill();
      top.pen.globalAlpha = 1;
      top.pen.setLineDash([]);
    }
    if (!current) return;
    if ('stroke' in current) {
      top.pen.fill(pathOf(outlineOf(current.stroke, current.nib, false)));
      const x = current.stroke.at(-2)!, y = current.stroke.at(-1)!;
      if (current.aid === 'offset') tipMark(x, y);
      if (current.aid === 'loupe') loupe(x, y);
      return;
    }
    top.pen.beginPath();
    top.pen.arc(current.x, current.y, current.reach, 0, 2 * Math.PI);
    top.pen.strokeStyle = top.pen.fillStyle;
    top.pen.stroke();
  }

  /** Por muchos avisos que mande el lápiz, se pinta una vez por fotograma. */
  function soon(): void {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      if (stale) { stale = false; paintPage(); }
      paintTop();
    });
  }
  const resized = new ResizeObserver(() => { stale = true; soon(); });
  resized.observe(host);
  return {
    redraw() { stale = true; soon(); },
    live(what) { current = what; soon(); },
    lasso(loop) { ring = loop; soon(); },
    shape(figure) { drafting = figure; soon(); },
    hide(figure) { hidden = figure; stale = true; soon(); },
    picture(what, frame, scale, type) {
      // Un PDF se imprime: siempre en papel claro. Se pinta de una vez, así que en la pantalla no se nota.
      const page = host.parentElement!, look = page.dataset['look'];
      if (type === 'image/jpeg' && look !== 'notebook') page.dataset['look'] = 'print';
      const canvas = document.createElement('canvas'), width = Math.ceil(widthOf(frame) * scale), height = Math.ceil(heightOf(frame) * scale), pen = canvas.getContext('2d')!;
      Object.assign(canvas, { width, height });
      pen.fillStyle = getComputedStyle(host.parentElement!).backgroundColor;
      pen.fillRect(0, 0, width, height);
      pen.fillStyle = getComputedStyle(host).color;
      paintSheet(pen, { ...what, view: { x: frame.left, y: frame.top, zoom: scale } }, width, height);
      if (look !== undefined) page.dataset['look'] = look;
      return new Promise((resolve, reject) => { canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('sin imagen'))), type, 0.92); });
    },
    dispose() {
      cancelAnimationFrame(frame);
      resized.disconnect();
      for (const { canvas } of layers) canvas.remove();
    },
  };
}
