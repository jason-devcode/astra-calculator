import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createEye } from '../eye';
import { middleBox, moved, resized, type Box } from '../focus';
import { initialSettings, settingsCodec, type Settings } from '../settings';
import { cssOf, plainTone, toned } from '../tone';

describe('ajustes de imagen', () => {
  it('sin tocar nada, no cambia nada', () => {
    expect(cssOf(plainTone)).toBe('');
    expect([0, 90, 255].map((light) => toned(plainTone, light))).toEqual([0, 90, 255]);
  });
  // Los valores salen de la definición de los filtros de CSS: brillo multiplica y contraste separa del gris medio.
  it.each([[1.5, 1, 100, 150], [2, 1, 200, 255], [1, 2, 100, 72.5], [1, 0, 10, 127.5], [0.5, 2, 200, 72.5]])('brillo %d y contraste %d dejan %d en %d', (bright, contrast, light, result) => {
    expect(toned({ bright, contrast }, light)).toBeCloseTo(result, 6);
  });
});

describe('lo que se recuerda', () => {
  const mine: Settings = { mode: 'photo', boxed: false, box: { x: 0.1, y: 0.2, width: 0.9, height: 0.5 }, tone: { bright: 1.5, contrast: 2 }, exposure: -1.5 };
  it('vuelve igual', () => expect(settingsCodec.decode(JSON.parse(JSON.stringify(settingsCodec.encode(mine))))).toEqual(mine));
  it('lo dañado vuelve a su valor sin perder lo demás', () => {
    expect(settingsCodec.decode({ ...mine, box: { x: 0.9, y: 0, width: 0.9, height: 1 }, tone: { bright: 'x', contrast: 1 } })).toEqual({ ...mine, box: initialSettings.box, tone: initialSettings.tone });
    expect(settingsCodec.decode('x')).toBeUndefined();
  });
});

describe('el recuadro', () => {
  it('se arrastra entero y se agranda por una esquina', () => {
    expect(moved({ x: 0.2, y: 0.2, width: 0.5, height: 0.25 }, 0.125, -0.125)).toEqual({ x: 0.325, y: 0.07500000000000001, width: 0.5, height: 0.25 });
    expect(resized({ x: 0.25, y: 0.25, width: 0.5, height: 0.25 }, 0.125, 0.25)).toEqual({ x: 0.25, y: 0.25, width: 0.625, height: 0.5 });
  });
  it('nunca se sale ni desaparece', () => fc.assert(fc.property(
    fc.array(fc.tuple(fc.boolean(), fc.double({ min: -2, max: 2, noNaN: true }), fc.double({ min: -2, max: 2, noNaN: true })), { maxLength: 20 }),
    (steps) => {
      const { x, y, width, height } = steps.reduce<Box>((box, [grow, dx, dy]) => (grow ? resized : moved)(box, dx, dy), middleBox);
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(Math.max(x + width, y + height)).toBeLessThanOrEqual(1 + 1e-9);
      expect(Math.min(width, height)).toBeGreaterThan(0.099);
    },
  )));
});

describe('cuándo leer', () => {
  const view = (light: number): number[] => Array.from({ length: 12 }, () => light);
  const looks = (...lights: number[]): boolean[] => { const eye = createEye(); return lights.map((light) => eye.glance(view(light))); };
  it('espera a que la imagen se quede quieta', () => expect(looks(0, 50, 100, 101)).toEqual([false, false, false, true]));
  it('no vuelve a leer lo mismo, y sí al cambiar', () => expect(looks(100, 100, 101, 100, 150, 150)).toEqual([false, true, false, false, false, true]));
  it('si no para de moverse, lee de vez en cuando', () => expect(looks(...Array.from({ length: 25 }, (_, i) => i * 9)).filter(Boolean)).toHaveLength(2));
  it('tras olvidar, lo mismo se lee otra vez', () => {
    const eye = createEye();
    eye.glance(view(9));
    expect([eye.glance(view(9)), eye.glance(view(9))]).toEqual([true, false]);
    eye.forget();
    expect(eye.glance(view(9))).toBe(true);
  });
});
