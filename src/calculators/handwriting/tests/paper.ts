import type { Gray } from '../photo';

/** Una raya de punta redonda: ax, ay, bx, by y, si no son los del boli, la mitad de su grosor y cuánto oscurece. */
export type Mark = readonly [ax: number, ay: number, bx: number, by: number, half?: number, tone?: number];
interface Paper {
  readonly marks: readonly Mark[];
  readonly width?: number;
  readonly height?: number;
  /** Luz que llega a cada punto, de 0 a 1. */
  readonly light?: (x: number, y: number) => number;
  /** Cada cuánto hay una raya impresa. */
  readonly grid?: number;
  readonly chalk?: boolean;
}

/** Una foto inventada de lo dibujado, con algo de grano. */
export function shot({ marks, width = 600, height = 400, light = () => 1, grid = 0, chalk = false }: Paper): Gray {
  const ink = new Float32Array(width * height);
  if (grid) for (let i = 0; i < ink.length; i++) if (i % width % grid === 0 || Math.floor(i / width) % grid === 0) ink[i] = 0.2;
  for (const [ax, ay, bx, by, half = 3, tone = 0.7] of marks) {
    const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1);
    for (let i = 0; i <= steps; i++) {
      const cx = ax + ((bx - ax) * i) / steps, cy = ay + ((by - ay) * i) / steps;
      for (let y = Math.ceil(cy - half); y <= cy + half; y++) for (let x = Math.ceil(cx - half); x <= cx + half; x++) if (Math.hypot(x - cx, y - cy) <= half) ink[y * width + x] = tone;
    }
  }
  return {
    width, height,
    light: Uint8Array.from(ink, (amount, i) => {
      const x = i % width, y = Math.floor(i / width), grain = ((i * 7919) % 13) - 6;
      return Math.min(Math.max(255 * light(x / width, y / height) * (chalk ? 0.2 + amount : 0.9 * (1 - amount)) + grain, 0), 255);
    }),
  };
}
