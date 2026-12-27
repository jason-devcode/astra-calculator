/** La foto a la vista, para rodear con el dedo la fórmula que se quiere. */
import type { Dispose } from '@/core/contracts';
import { frameOf, heightOf, middleOf, widthOf, type Frame, type Stroke } from './ink';
import { bindPen } from './pen';

/** Lo rodeado, en píxeles de la foto. */
export interface Choice { readonly frame: Frame; readonly has: (stroke: Stroke) => boolean }

/** Un gesto menor que esto, en píxeles de pantalla, es un toque sin querer. */
const LEAST = 24;
/** Si el gesto encierra menos parte de su caja, no es un lazo sino una diagonal: vale la caja entera. */
const LOOP = 0.4;

/** Si un punto queda dentro de un lazo: desde él se cruza su borde un número impar de veces. */
export function circled(loop: Stroke, x: number, y: number): boolean {
  const count = loop.length / 2;
  let inside = false;
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count, ax = loop[i * 2]!, ay = loop[i * 2 + 1]!, bx = loop[next * 2]!, by = loop[next * 2 + 1]!;
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) inside = !inside;
  }
  return inside;
}

/** Lo que rodea un gesto; null si es demasiado pequeño. `scale` pasa de la foto a la pantalla. */
export function choiceOf(gesture: Stroke, scale: number, left: number, top: number): Choice | null {
  const seen = frameOf([gesture]);
  if (Math.max(widthOf(seen), heightOf(seen)) < LEAST || Math.min(widthOf(seen), heightOf(seen)) < LEAST / 3) return null;
  const loop = gesture.map((value, i) => (value - (i % 2 ? top : left)) / scale), frame = frameOf([loop]);
  const count = loop.length / 2, corner = (i: number): readonly [number, number] => [loop[(i % count) * 2]!, loop[(i % count) * 2 + 1]!];
  let area = 0;
  for (let i = 0; i < count; i++) { const [ax, ay] = corner(i), [bx, by] = corner(i + 1); area += (ax * by - bx * ay) / 2; }
  if (Math.abs(area) < widthOf(frame) * heightOf(frame) * LOOP) return { frame, has: () => true };
  return {
    frame,
    has: (stroke) => circled(loop, ...middleOf(frameOf([stroke]))),
  };
}

export interface Chooser { /** `seen` es la misma imagen, ya con sus filtros. */ show(photo: ImageBitmap, seen?: CanvasImageSource): void; dispose: Dispose }

export function createChooser(canvas: HTMLCanvasElement, chosen: (choice: Choice) => void): Chooser {
  const pen = canvas.getContext('2d')!;
  let photo: ImageBitmap | undefined, look: CanvasImageSource | undefined;
  let scale = 1, left = 0, top = 0;

  function paint(gesture: Stroke | null = null): void {
    if (!photo || !canvas.clientWidth) return;
    const { clientWidth: width, clientHeight: height } = canvas, dense = window.devicePixelRatio || 1;
    canvas.width = width * dense; // cambiar el tamaño también lo borra
    canvas.height = height * dense;
    scale = Math.min(width / photo.width, height / photo.height);
    left = (width - photo.width * scale) / 2;
    top = (height - photo.height * scale) / 2;
    pen.scale(dense, dense);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(look ?? photo, left, top, photo.width * scale, photo.height * scale);
    if (!gesture) return;
    pen.beginPath();
    for (let i = 0; i < gesture.length; i += 2) pen.lineTo(gesture[i]!, gesture[i + 1]!);
    Object.assign(pen, { strokeStyle: getComputedStyle(canvas).color, lineWidth: 3, lineJoin: 'round', lineCap: 'round' });
    pen.stroke();
  }

  const stopPen = bindPen(canvas, {
    move: (trail) => paint(trail?.points),
    end({ points: gesture }) {
      const choice = choiceOf(gesture, scale, left, top);
      if (choice) chosen(choice); else paint();
    },
  });
  const resized = new ResizeObserver(() => paint());
  resized.observe(canvas);
  return {
    show(next, seen) { photo = next; look = seen; paint(); },
    dispose() { stopPen(); resized.disconnect(); },
  };
}
