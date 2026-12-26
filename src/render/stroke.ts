/**
 * Convierte una polilínea en triángulos (x, y) con uniones biseladas.
 * Un punto no finito corta el trazo: así se dibujan las discontinuidades.
 */
export function strokeTriangles(points: Float32Array, thickness: number): Float32Array {
  const segments = Math.max(0, points.length / 2 - 1);
  const out = new Float32Array(segments * 24); // 2 triángulos de segmento + 2 de unión
  const half = thickness / 2;
  let n = 0;
  let joined = false;
  let px = 0;
  let py = 0;
  const triangle = (...xy: [number, number, number, number, number, number]): void => {
    out.set(xy, n);
    n += 6;
  };
  for (let i = 0; i < segments * 2; i += 2) {
    const x0 = points[i]!, y0 = points[i + 1]!, x1 = points[i + 2]!, y1 = points[i + 3]!;
    const length = Math.hypot(x1 - x0, y1 - y0);
    if (!Number.isFinite(length)) {
      joined = false;
      continue;
    }
    if (length === 0) continue;
    const nx = (-(y1 - y0) / length) * half;
    const ny = ((x1 - x0) / length) * half;
    if (joined) {
      triangle(x0, y0, x0 + px, y0 + py, x0 + nx, y0 + ny);
      triangle(x0, y0, x0 - px, y0 - py, x0 - nx, y0 - ny);
    }
    triangle(x0 + nx, y0 + ny, x0 - nx, y0 - ny, x1 + nx, y1 + ny);
    triangle(x1 + nx, y1 + ny, x0 - nx, y0 - ny, x1 - nx, y1 - ny);
    px = nx;
    py = ny;
    joined = true;
  }
  return out.subarray(0, n);
}
