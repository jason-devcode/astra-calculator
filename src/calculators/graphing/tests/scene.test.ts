import { expect, it } from 'vitest';
import { initialState, reduce, type Action, type State } from '../engine';
import { decodeScene, encodeScene } from '../scene';

const scene = ([
  { type: 'edit', index: 0, text: 'a x^2' }, { type: 'create', name: 'a' }, { type: 'slider', index: 1, slider: { min: 0, max: 2, step: 0.5 } },
  { type: 'toggle', index: 0 }, { type: 'window', window: { x: 3, y: -1, ux: 0.1, uy: 2 } }, { type: 'name', name: 'unitX', text: 'π' }, { type: 'switch', name: 'grid' },
] satisfies Action[]).reduce<State>(reduce, initialState);
const saved = () => JSON.parse(JSON.stringify(encodeScene(scene)));

it('una escena vuelve entera: filas, ocultas, límites, ventana y ajustes', () => expect(decodeScene(saved())).toEqual(scene));

it('si algo está dañado se salva lo demás, siempre que haya filas', () => {
  expect(decodeScene({ ...saved(), window: { x: 'a' }, settings: 7 })).toEqual({ ...scene, window: initialState.window, settings: initialState.settings });
  for (const raw of [null, 7, 'x', {}, { ...saved(), slots: [] }]) expect(decodeScene(raw)).toBeUndefined();
});
