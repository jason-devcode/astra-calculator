/** Dibuja la tinta. Lo ya escrito va en una capa y el trazo a medias en otra: así escribir cuesta lo mismo con la hoja llena. */
import { getStroke } from 'perfect-freehand';
import type { Dispose } from '@/core/contracts';
import type { Nib, Stroke } from './ink';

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

export interface Sheet { readonly strokes: readonly Stroke[]; readonly nibs: readonly (Nib | null)[]; /** De la hoja a la pantalla. */ readonly scale: number; /** Trazos que se están borrando. */ readonly fading: ReadonlySet<number> }
export interface Sketch {
  /** Vuelve a pintar lo escrito. */
  redraw(): void;
  /** El trazo a medias, en píxeles de pantalla, o el sitio de la goma; null, nada. */
  live(what: { stroke: Stroke; nib: Nib } | { x: number; y: number; reach: number } | null): void;
  dispose: Dispose;
}

const PLAIN: Nib = { size: 5 };

export function createSketch(host: HTMLElement, sheet: (width: number, height: number) => Sheet): Sketch {
  const layers = [0, 1].map(() => {
    const canvas = document.createElement('canvas');
    canvas.className = 'scene-canvas';
    host.append(canvas);
    return { canvas, pen: canvas.getContext('2d')! };
  });
  const [page, top] = layers as [typeof layers[0], typeof layers[0]];
  /** Los bordes ya calculados: un trazo no cambia, solo se añade o se quita. */
  const paths = new WeakMap<Stroke, { size: number; path: Path2D }>();
  let current: Parameters<Sketch['live']>[0] = null, frame = 0, stale = true;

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
    const { strokes, nibs, scale, fading } = sheet(host.clientWidth, host.clientHeight);
    page.pen.scale(scale, scale);
    strokes.forEach((stroke, i) => {
      const nib = nibs[i] ?? PLAIN;
      // Muy reducido, un trazo tan grueso como los demás taparía la letra.
      const size = Math.max(nib.size * Math.min(scale * 1.5, 1), 1.5) / scale;
      let kept = paths.get(stroke);
      if (kept?.size !== size) paths.set(stroke, kept = { size, path: pathOf(outlineOf(stroke, { ...nib, size }, true)) });
      page.pen.globalAlpha = fading.has(i) ? 0.25 : 1;
      page.pen.fill(kept.path);
    });
    page.pen.globalAlpha = 1;
  }

  function paintTop(): void {
    clear(top);
    if (!current) return;
    if ('stroke' in current) return top.pen.fill(pathOf(outlineOf(current.stroke, current.nib, false)));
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
    dispose() {
      cancelAnimationFrame(frame);
      resized.disconnect();
      for (const { canvas } of layers) canvas.remove();
    },
  };
}
