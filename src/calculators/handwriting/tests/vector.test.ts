import { describe, expect, it } from 'vitest';
import { filtered } from '../filters';
import type { Gray } from '../photo';
import { toneOf } from '../tone';
import { curvesOf, nibOf, traced } from '../vector';

const WIDTH = 480, HEIGHT = 360;
/** Tinta sobre papel, pixelada: cada cuadro de `block` es de un solo tono. */
function sheet(ink: (x: number, y: number) => boolean, block = 1): Gray {
  const light = Uint8Array.from({ length: WIDTH * HEIGHT }, (_, at) => (ink(Math.floor((at % WIDTH) / block) * block + block / 2, Math.floor(Math.floor(at / WIDTH) / block) * block + block / 2) ? 30 : 235));
  return { width: WIDTH, height: HEIGHT, light };
}
const at = ({ light }: Gray, x: number, y: number): number => light[y * WIDTH + x]!;

describe('vectorizar', () => {
  it('una recta inclinada y pixelada sale recta, de dos puntas a dos puntas', () => {
    const { strokes } = curvesOf(sheet((x, y) => Math.abs(y - 60 - x / 2) < 6 && x > 60 && x < 400, 4), 1);
    expect(strokes).toHaveLength(1);
    const [stroke] = strokes, last = stroke!.length - 2, [ax, ay, bx, by] = [stroke![0]!, stroke![1]!, stroke![last]!, stroke![last + 1]!], length = Math.hypot(bx - ax, by - ay);
    // Recta del todo, aunque los escalones midan cuatro; y las puntas, en su sitio.
    for (let i = 0; i <= last; i += 2) expect(Math.abs((bx - ax) * (stroke![i + 1]! - ay) - (by - ay) * (stroke![i]! - ax)) / length).toBeLessThan(1);
    for (const [x, y] of [[ax, ay], [bx, by]] as const) expect(Math.abs(y - 60 - x / 2)).toBeLessThan(6);
    expect(length).toBeGreaterThan(340);
  });
  it('conserva lo ancho, también cuando cambia a lo largo del trazo', () => {
    const { widths: [even] } = curvesOf(sheet((x, y) => Math.abs(y - 180) < 7 && x > 60 && x < 400), 1), { widths: [wedge] } = curvesOf(sheet((x, y) => Math.abs(y - 180) < 4 + (x - 60) / 60 && x > 60 && x < 400), 1);
    for (const width of even!) expect(Math.abs(width - 14)).toBeLessThan(2.5);
    expect(Math.max(...wedge!) / Math.min(...wedge!)).toBeGreaterThan(1.5);
  });
  it('dibujados de nuevo, tapan lo mismo que la tinta', () => {
    const ink = (x: number, y: number): boolean => Math.abs(Math.hypot(x - 240, y - 180) - 90) < 6, image = sheet(ink, 3), drawn = traced(curvesOf(image, 1), WIDTH, HEIGHT);
    let away = 0, inked = 0;
    for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) { if (ink(x, y)) inked++; if ((at(drawn, x, y) < 128) !== ink(x, y)) away++; }
    expect(away / inked).toBeLessThan(0.2);
  });
  it('sin nada escrito queda en blanco', () => expect(traced(curvesOf(sheet(() => false), 1), WIDTH, HEIGHT).light.every((light) => light === 255)).toBe(true));
  it('es un filtro más: lo que va antes lo prepara y lo que va después lo retoca', () => {
    const { width, height, light } = sheet((x, y) => Math.abs(y - 180) < 7 && x > 60 && x < 400), data = new Uint8ClampedArray(light.length * 4);
    light.forEach((value, i) => data.fill(value, i * 4, i * 4 + 3));
    const view = filtered({ width, height, data }, toneOf({ vector: 1, bright: 0.5 }), 1);
    expect([at(view, 200, 180), at(view, 200, 60)]).toEqual([0, 128]);
  });
  it('en la hoja el lápiz sale igual de ancho', () => {
    // perfect-freehand dibuja de 0,55 a 1,45 veces el tamaño, según la presión.
    const { size, force } = nibOf([8, 10, 12], 2);
    expect(size).toBe(20);
    expect(force!.map((value) => Math.round(size * (0.55 + 0.9 * value)))).toEqual([16, 20, 24]);
  });
});
