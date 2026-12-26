import type { Rgba, Surface } from '@/core/contracts';

const css = ([r, g, b, a]: Rgba): string => `rgb(${r * 255} ${g * 255} ${b * 255} / ${a})`;

export function createCanvas2d(canvas: HTMLCanvasElement): Surface | null {
  const context = canvas.getContext('2d');
  if (!context) return null;
  const ctx = context;
  let width = 0;
  let height = 0;
  return {
    backend: 'canvas2d',
    canvas,
    resize(w, h, dpr) {
      width = w;
      height = h;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineJoin = 'bevel';
    },
    clear(color) {
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = css(color);
      ctx.fillRect(0, 0, width, height);
    },
    rect(x, y, w, h, color) {
      ctx.fillStyle = css(color);
      ctx.fillRect(x, y, w, h);
    },
    polyline(points, thickness, color) {
      ctx.beginPath();
      let drawing = false;
      for (let i = 0; i + 1 < points.length; i += 2) {
        const x = points[i]!, y = points[i + 1]!;
        if (!Number.isFinite(x) || !Number.isFinite(y)) drawing = false;
        else if (drawing) ctx.lineTo(x, y);
        else {
          ctx.moveTo(x, y);
          drawing = true;
        }
      }
      ctx.strokeStyle = css(color);
      ctx.lineWidth = thickness;
      ctx.stroke();
    },
    dispose() {
      canvas.width = canvas.height = 0; // libera el búfer sin esperar al recolector
    },
  };
}
