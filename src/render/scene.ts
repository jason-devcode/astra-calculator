import type { Scene, Surface } from '@/core/contracts';
import { createCanvas2d } from './canvas2d';
import { createWebgl } from './webgl';

function createSurface(host: HTMLElement, prefer: Surface['backend']): Surface {
  const factories = prefer === 'webgl' ? [createWebgl, createCanvas2d] : [createCanvas2d];
  for (const create of factories) {
    // Un canvas queda ligado a su primer contexto: cada intento necesita uno nuevo.
    const canvas = document.createElement('canvas');
    canvas.className = 'scene-canvas';
    const surface = create(canvas);
    if (surface) {
      host.append(canvas);
      return surface;
    }
  }
  throw new Error('No hay ningún backend de dibujo disponible');
}

export function createScene(
  host: HTMLElement,
  draw: (surface: Surface, width: number, height: number) => void,
  prefer: Surface['backend'] = 'webgl',
): Scene {
  let surface = createSurface(host, prefer);

  function redraw(): void {
    const { clientWidth: width, clientHeight: height } = host;
    if (width === 0 || height === 0) return;
    surface.resize(width, height, devicePixelRatio || 1);
    draw(surface, width, height);
  }

  function onLost(): void {
    surface.canvas.remove();
    surface = createSurface(host, 'canvas2d');
    redraw();
  }

  if (surface.backend === 'webgl') surface.canvas.addEventListener('webglcontextlost', onLost, { once: true });
  const observer = new ResizeObserver(redraw);
  observer.observe(host);
  redraw();

  return {
    get backend() {
      return surface.backend;
    },
    redraw,
    dispose() {
      observer.disconnect();
      surface.canvas.removeEventListener('webglcontextlost', onLost);
      surface.dispose();
      surface.canvas.remove();
    },
  };
}
