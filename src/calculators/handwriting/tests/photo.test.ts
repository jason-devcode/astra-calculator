import { describe, expect, it } from 'vitest';
import { frameOf, type Stroke } from '../ink';
import { placed, strokesOf } from '../photo';
import { shot, type Mark } from './paper';

const frame = (strokes: readonly Stroke[]): number[] => Object.values(frameOf(strokes));
/** Cada lado, a menos de unos píxeles de donde se dibujó. */
const near = (strokes: readonly Stroke[], sides: number[], within = 5): void => frame(strokes).forEach((side, i) => expect(Math.abs(side - sides[i]!), `lado ${i}`).toBeLessThanOrEqual(within));

const bar: Mark = [150, 200, 450, 200];
const plus: Mark[] = [[200, 200, 400, 200], [300, 100, 300, 300]];

describe('de la tinta a los trazos', () => {
  it('una raya gruesa es un solo trazo por su centro', () => {
    const strokes = strokesOf(shot({ marks: [bar] }));
    expect(strokes).toHaveLength(1);
    near(strokes, [150, 200, 450, 200]);
  });
  it('un + conserva sus cuatro puntas, sin pelos de más', () => {
    const strokes = strokesOf(shot({ marks: plus }));
    near(strokes, [200, 100, 400, 300]);
    expect(strokes.length).toBeLessThanOrEqual(5);
  });
  it('un cuadrado sigue cerrado', () => {
    const strokes = strokesOf(shot({ marks: [[200, 100, 400, 100], [400, 100, 400, 300], [400, 300, 200, 300], [200, 300, 200, 100]] }));
    near(strokes, [200, 100, 400, 300]);
    const [first, last] = [strokes[0]!.slice(0, 2), strokes.at(-1)!.slice(-2)];
    expect(Math.hypot(first[0]! - last[0]!, first[1]! - last[1]!)).toBeLessThan(3);
  });
  it('un punto se conserva', () => expect(strokesOf(shot({ marks: [bar, [300, 260, 300, 260]] }))).toHaveLength(2));
});

describe('lo que no es tinta', () => {
  it('si se rodea justo, el trazo que se sale un poco se conserva; el filo del papel y lo que asoma de otra línea, no', () => {
    // La hoja de prueba mide 600 × 400: una diagonal que empieza fuera, una raya pegada al borde de arriba y un rabito de la línea anterior.
    near(strokesOf(shot({ marks: [...plus, [-20, 340, 130, 60]] })), [0, 60, 400, 303], 6);
    near(strokesOf(shot({ marks: [...plus, [0, 1, 599, 1]] })), [200, 100, 400, 300]);
    near(strokesOf(shot({ marks: [...plus, [500, -10, 505, 25]] })), [200, 100, 400, 300]);
  });
  it('papel vacío, aunque la luz cambie: nada', () => {
    expect(strokesOf(shot({ marks: [] }))).toEqual([]);
    expect(strokesOf(shot({ marks: [], light: (x) => 0.4 + x * 0.6 }))).toEqual([]);
  });
  it('ni una sombra ni una cuadrícula cambian lo leído', () => {
    near(strokesOf(shot({ marks: plus, light: (x, y) => (x + y > 0.9 ? 0.55 : 1) })), [200, 100, 400, 300]);
    near(strokesOf(shot({ marks: plus, grid: 40 })), [200, 100, 400, 300]);
  });
  it('la mesa que asoma detrás del papel no cuenta', () => near(strokesOf(shot({ marks: plus, light: (x) => (x < 0.12 ? 0.25 : 1) })), [200, 100, 400, 300]));
  it('una mancha tampoco', () => near(strokesOf(shot({ marks: [...plus, [500, 60, 501, 60, 30]] })), [200, 100, 400, 300]));
  it('la letra clara, donde la foto está desenfocada, tampoco se pierde', () => {
    // Cinco rayas cada vez más tenues: la última oscurece algo más de la mitad que la primera.
    const marks = [0.75, 0.68, 0.6, 0.52, 0.45].map((tone, i): Mark => [60 + i * 60, 150, 60 + i * 60, 250, 3, tone]);
    expect(strokesOf(shot({ marks }))).toHaveLength(5);
  });
  it('el resplandor de una pantalla no es tinta: un igual siguen siendo dos rayas', () => {
    const width = 400, height = 200, light = new Uint8Array(width * height).fill(2), rows = [92, 106];
    // Cada raya mide 4 píxeles y brilla cada vez menos hasta 7 más allá, así que entre las dos no hay negro.
    for (let y = 0; y < height; y++) for (let x = 120; x < 280; x++) { const far = Math.min(...rows.map((row) => Math.max(Math.abs(y - row) - 2, 0))); if (far < 8) light[y * width + x] = far ? Math.round(40 - far * 4) : 170; }
    const strokes = strokesOf({ width, height, light });
    expect(strokes.map((stroke) => Math.round(frameOf([stroke]).top)).sort((a, b) => a - b).map((top, i) => Math.abs(top - rows[i]!) <= 3)).toEqual([true, true]);
  });
  it('una raya fina y pálida se conserva entre letras marcadas, salvo que sea la cuadrícula del papel', () => {
    const width = 600, height = 200, draw = (pale: (x: number, y: number) => boolean) => {
      const light = new Uint8Array(width * height).fill(235);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        if (pale(x, y)) light[y * width + x] = 85;
        if ([100, 180, 400, 480].some((at) => Math.abs(x - at) < 4) && y > 50 && y < 150) light[y * width + x] = 20;
      }
      return strokesOf({ width, height, light });
    };
    expect(draw(() => false)).toHaveLength(4);
    expect(draw((x, y) => (y === 100 || y === 101) && x > 270 && x < 310)).toHaveLength(5); // un menos, entre las letras
    expect(draw((x, y) => (y === 100 || y === 101) && x > 200 && x < 390)).toHaveLength(4); // una línea del cuaderno, entre dos letras
  });
  it('la tiza en una pizarra se lee igual', () => near(strokesOf(shot({ marks: plus, chalk: true })), [200, 100, 400, 300]));
});

it('en la hoja queda en su sitio, con la letra del tamaño de siempre y sin deformar', () => {
  // Letras de 10 de alto y una raya larga: la raya no cuenta como letra.
  const strokes = [[100, 50, 105, 60], [120, 50, 125, 60], [140, 50, 145, 60], [90, 70, 200, 70]], result = placed(strokes, 30, 500);
  expect(frame(result)).toEqual([30, 500, 470, 580]);
  expect(result[0]).toEqual([70, 500, 90, 540]);
});

it('una integral alta no deja diminuta la fórmula', () => {
  const letter = (x: number) => [x, 100, x, 140], line = [40, 100, 160, 220, 280].map(letter), tall = [[10, 0, 10, 260], [190, 0, 190, 260]];
  const size = (strokes: number[][]) => { const [, first] = placed(strokes, 0, 0).map((stroke) => stroke[3]! - stroke[1]!).sort((a, b) => a - b); return Math.round(first!); };
  expect([size(line), size([...line, ...tall])]).toEqual([40, 40]);
});
