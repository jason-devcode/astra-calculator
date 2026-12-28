import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { autoTone } from '../auto';
import { filtered, gridOf, type Pixels } from '../filters';
import { activeOf, cssOf, isSimple, KINDS, moved, plainTone, readTone, toneOf, toned } from '../tone';

const WIDTH = 480, HEIGHT = 360;
type Color = readonly [number, number, number];
const cream: Color = [240, 230, 200], brown: Color = [150, 120, 90], blue: Color = [30, 40, 120];
/** Un papel con lo que se le pinte: `ink` da el color de cada punto, o nada. */
function sheet(ink: (x: number, y: number) => Color | undefined, paper: Color = cream): Pixels {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) data.set([...(ink(x, y) ?? paper), 255], (y * WIDTH + x) * 4);
  return { width: WIDTH, height: HEIGHT, data };
}
const ruled = (x: number, y: number): boolean => x % 40 < 2 || y % 40 < 2;
/** Una diagonal de boli, que cruza muchas rayas, y una de fracción, horizontal y tan larga como la cuadrícula. */
const pen = (x: number, y: number): boolean => Math.abs(x - 100 - (y - 60)) < 3 && y > 60 && y < 280 || (Math.abs(y - 310) < 2 && x > 60 && x < 420);
const at = ({ light }: { light: Uint8Array }, x: number, y: number): number => light[y * WIDTH + x]!;
/** Sin `toEqual`: enseñar la diferencia entre dos imágenes enteras tarda minutos. */
const same = (a: { light: Uint8Array }, b: { light: Uint8Array }): boolean => a.light.every((light, i) => Math.abs(light - b.light[i]!) <= 1);
const show = (image: Pixels, values: Parameters<typeof toneOf>[0]) => filtered(image, toneOf(values), 1);

describe('filtros', () => {
  it('sin tocar nada sale la luz de siempre', () => {
    const plain = filtered(sheet((x) => (x < 240 ? [255, 0, 0] : undefined)), plainTone, 1);
    expect([at(plain, 10, 10), at(plain, 300, 10)]).toEqual([77, 230]); // 0,3 del rojo, y 240·0,3 + 230·0,59 + 200·0,11 = 229,7
  });
  it('quitar el papel deja blanco su color, sea el que sea, y oscura la tinta', () => {
    for (const paper of [cream, [40, 60, 50]] as const) {
      const image = show(sheet((x, y) => (pen(x, y) ? (paper === cream ? blue : [230, 230, 230]) : undefined), paper), { paper: 0.3 });
      expect([at(image, 400, 100), at(image, 150, 110) < 110]).toEqual([255, true]);
    }
  });
  it('quitar la cuadrícula borra las rayas y deja entero el boli que las cruza', () => {
    const image = show(sheet((x, y) => (pen(x, y) ? blue : ruled(x, y) ? brown : undefined)), { grid: 1 });
    let rules = 0, broken = 0;
    for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) if (ruled(x, y) && !pen(x - 4, y) && !pen(x + 4, y) && !pen(x, y - 4) && !pen(x, y + 4) && !pen(x, y) && at(image, x, y) < 200) rules++;
    for (let y = 65; y < 275; y++) if (at(image, 100 + y - 60, y) > 120) broken++;
    for (let x = 65; x < 415; x++) if (at(image, x, 310) > 120) broken++;
    expect([rules, broken]).toEqual([0, 0]);
  });
  it('si no hay cuadrícula, quitarla no cambia nada', () => {
    const image = sheet((x, y) => (pen(x, y) ? blue : undefined));
    expect(same(show(image, { grid: 1 }), filtered(image, plainTone, 1))).toBe(true);
  });
  it('desenfocar reparte la luz sin perderla, y la nitidez separa más el borde', () => {
    const edge = sheet((x) => (x < 240 ? [100, 100, 100] : [200, 200, 200])), soft = show(edge, { blur: 3 }), hard = show(edge, { sharp: 2 });
    expect([at(soft, 20, 50), at(soft, 460, 50)]).toEqual([100, 200]);
    expect(Math.abs(at(soft, 239, 50) + at(soft, 240, 50) - 300)).toBeLessThanOrEqual(2);
    expect([at(hard, 239, 50) < 100, at(hard, 240, 50) > 200]).toEqual([true, true]);
  });
  it('suavizar quita los escalones de una diagonal pixelada sin emborronarla', () => {
    // Una captura pequeña ampliada: cada píxel es un cuadro de 6. El borde ideal es la recta x = y.
    const image = sheet((x, y) => (Math.floor(x / 6) > Math.floor(y / 6) ? [20, 20, 20] : undefined)), smooth = show(image, { smooth: 4 }), blur = show(image, { blur: 4 });
    /** Lo que se aparta el borde de la recta, y cuántos puntos quedan a medias. */
    const edge = (view: { light: Uint8Array }) => { let away = 0, vague = 0; for (let y = 60; y < 300; y++) { let x = y - 20; while (at(view, x, y) > 125) x++; away = Math.max(away, Math.abs(x - y)); for (let near = y - 20; near < y + 20; near++) if (at(view, near, y) > 60 && at(view, near, y) < 190) vague++; } return [away, vague / 240] as const; };
    const [before] = edge(filtered(image, plainTone, 1)), [after, vague] = edge(smooth), [, foggy] = edge(blur);
    expect(before).toBeGreaterThanOrEqual(5);
    expect(after).toBeLessThanOrEqual(before - 2);
    expect(vague).toBeLessThan(foggy * 0.7);
  });
  it('el orden cuenta: enfocar lo desenfocado no es desenfocar lo enfocado', () => {
    const image = sheet((x, y) => (pen(x, y) ? blue : undefined)), tone = toneOf({ blur: 2, sharp: 3, contrast: 2 });
    expect(same(filtered(image, moved(tone, 'blur', 1), 1), filtered(image, tone, 1))).toBe(false);
  });
});

describe('ajuste automático', () => {
  it('con cuadrícula marcada, la quita; sin ella o si es muy tenue, no toca nada', () => {
    const on = (rule: Color | undefined) => activeOf(autoTone(sheet((x, y) => (pen(x, y) ? blue : ruled(x, y) ? rule : undefined)), 1)).map(({ kind }) => kind);
    expect(on(brown)).toContain('grid');
    expect([on(undefined), on([225, 215, 185])]).toEqual([[], []]);
  });
});

describe('el vistazo a la cuadrícula', () => {
  it('sin mirarla despacio, dice lo mismo que quitarla: cuánto se marca frente al boli', () => {
    const strength = (rule: Color | undefined) => gridOf(sheet((x, y) => (pen(x, y) ? blue : ruled(x, y) ? rule : undefined)), 1);
    expect([strength(brown) > 0.42, strength([225, 215, 185]) < 0.42, strength(undefined) < 0.42]).toEqual([true, true, true]);
  });
});

describe('la pila de filtros', () => {
  it('se mueve de uno en uno, y cada filtro sigue estando una vez', async () => {
    await fc.assert(fc.property(fc.array(fc.tuple(fc.constantFrom(...KINDS), fc.constantFrom(-1 as const, 1 as const)), { maxLength: 30 }), (steps) => {
      const tone = steps.reduce((now, [kind, by]) => moved(now, kind, by), plainTone);
      expect(tone.map(({ kind }) => kind).sort()).toEqual([...KINDS].sort());
      expect(readTone(JSON.parse(JSON.stringify(tone)))).toEqual(tone);
    }));
    expect(moved(plainTone, KINDS[0]!, -1)).toBe(plainTone);
  });
  it('oculto no cambia nada, pero conserva su valor', () => {
    const hidden = toneOf({ blur: 3 }).map((filter) => ({ ...filter, on: false }));
    expect([activeOf(hidden), hidden.find(({ kind }) => kind === 'blur')!.value]).toEqual([[], 3]);
  });
  it('lo guardado antes de tener orden se conserva, y lo dañado queda sin tocar', () => {
    expect(readTone({ bright: 1.5, contrast: 9 })).toEqual(toneOf({ bright: 1.5 }));
    for (const raw of [undefined, null, 5, 'x', [null, 5, { kind: 'x' }, { kind: 'toString', value: 1 }]]) expect(readTone(raw)).toEqual(plainTone);
    // Uno que aún no existía entra en su sitio, no al final.
    expect(readTone(plainTone.filter(({ kind }) => kind !== 'smooth'))).toEqual(plainTone);
    expect(readTone([{ kind: 'gamma', value: 99, on: true }, { kind: 'gamma', value: 2, on: true }]).filter(({ kind }) => kind === 'gamma')).toEqual([{ kind: 'gamma', value: 1, on: true }]);
  });
  it('lo que sabe pintar el navegador lo pinta él, en el mismo orden', () => {
    expect([cssOf(plainTone), isSimple(toneOf({ gamma: 2 })), cssOf(toneOf({ bright: 1.5, contrast: 2 }))]).toEqual(['', false, 'brightness(1.5) contrast(2)']);
    expect(cssOf(moved(toneOf({ bright: 1.5, contrast: 2 }), 'contrast', -1))).toBe('contrast(2) brightness(1.5)');
  });
  // Valores de la definición de los filtros de CSS, y de la gamma: raíz cuadrada con 2.
  it.each([['bright', 1.5, 0.4, 0.6], ['bright', 2, 0.8, 1], ['contrast', 2, 0.4, 0.3], ['contrast', 2.5, 0.1, 0], ['gamma', 2, 0.25, 0.5], ['gamma', 0.5, 0.5, 0.25]] as const)('%s %d deja %d en %d', (kind, value, light, result) => {
    expect(toned(kind, value, light)).toBeCloseTo(result, 6);
  });
});
