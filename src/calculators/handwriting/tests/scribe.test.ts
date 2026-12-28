import { expect, it } from 'vitest';
import { emptyPage, pick, type Page } from '../engine';
import type { Stroke } from '../ink';
import { createScribe, lookAlong } from '../scribe';
import { spansOf } from '../spans';
import type { Watcher } from '../watcher';

const pageOf = (...strokes: Stroke[]): Page => ({ ...emptyPage, strokes, nibs: strokes.map(() => ({ size: 5 })) });
/** Un lector que contesta cuando se le dice, con la posición del primer trazo. */
function setup(changed: () => void = () => undefined) {
  const asked: { strokes: readonly Stroke[]; answer: (label: string | null) => void }[] = [];
  let cancels = 0;
  const watcher = {
    ready: true, failed: false, cancel: () => { cancels++; asked.at(-1)?.answer(null); }, dispose: () => undefined, strokes: async () => null,
    read: (strokes: readonly Stroke[]) => new Promise((resolve) => { asked.push({ strokes, answer: (label) => resolve(label === null ? null : [{ label, options: [{ label, score: 0 }] }]) }); }),
  } as unknown as Watcher;
  return { asked, cancels: () => cancels, scribe: createScribe(() => watcher, () => undefined, () => changed()) };
}
const settle = () => new Promise((resolve) => { setTimeout(resolve); });

it('al escribir en una expresión, las demás no se vuelven a leer', async () => {
  const { asked, scribe } = setup(), page = pageOf([0, 0, 0, 40], [500, 0, 500, 40]);
  scribe.want([pick(page, [0]), pick(page, [1])]);
  asked[0]!.answer('a');
  await settle();
  asked[1]!.answer('b');
  await settle();
  const more: Page = { ...page, strokes: [...page.strokes, [510, 0, 510, 40]], nibs: [...page.nibs, { size: 5 }] };
  scribe.want([pick(more, [1, 2]), pick(more, [0])]);
  expect(asked).toHaveLength(3);
  expect(asked[2]!.strokes).toHaveLength(2);
  expect(scribe.reading(more, [0])?.latex).toBe('a');
});

it('lo que ya no hace falta se deja a medias, y al deshacer se lee otra vez', async () => {
  const { asked, cancels, scribe } = setup(), one = pageOf([0, 0, 0, 40]);
  scribe.want([one]);
  scribe.want([]);
  await settle();
  expect(cancels()).toBe(1);
  scribe.want([one]);
  asked[1]!.answer('a');
  await settle();
  expect(scribe.reading(one, [0])?.latex).toBe('a');
});

it('si algo falla al avisar, se sigue leyendo', async () => {
  const failed: unknown[] = [], keep = (error: unknown): void => { failed.push(error); };
  process.on('unhandledRejection', keep);
  let fail = true;
  const { asked, scribe } = setup(() => { if (fail) throw new Error('hoja cambiada'); });
  scribe.want([pageOf([0, 0, 0, 40])]);
  asked[0]!.answer('a');
  await settle();
  fail = false;
  const two = pageOf([9, 0, 9, 40]);
  scribe.want([two]);
  expect(asked).toHaveLength(2);
  asked[1]!.answer('b');
  await settle();
  process.off('unhandledRejection', keep);
  expect(scribe.reading(two, [0])?.latex).toBe('b');
});

it('lo que se recuerda de otro día no se vuelve a leer, ni espera al lector', () => {
  const one = pageOf([0, 0, 0, 40]), two = pageOf([9, 0, 9, 40]), asked: unknown[] = [];
  const watcher = { ready: false, failed: false, cancel: () => undefined, dispose: () => undefined, strokes: async () => null, read: async (strokes: unknown) => { asked.push(strokes); return null; } } as unknown as Watcher;
  const scribe = createScribe(() => watcher, () => undefined, () => undefined, (strokes) => (strokes[0]![0] === 0 ? [{ label: 'a', options: [] }] : undefined));
  scribe.want([one, two]);
  expect([scribe.reading(one, [0])?.latex, scribe.reading(two, [0])?.latex, asked]).toEqual(['a', '', []]);
});

it('con dos lectores, los tramos de una línea larga se leen a la vez y salen en su orden', async () => {
  const line: Stroke[] = Array.from({ length: 40 }, (_, i) => [i * 40, 0, i * 40 + 20, 40]), spans = spansOf(line);
  expect(spans.length).toBeGreaterThan(2);
  let now = 0, most = 0;
  // El primer tramo tarda más que los otros: aun así, va delante.
  const look = async (strokes: readonly Stroke[], lane: number) => { most = Math.max(most, ++now); await new Promise((resolve) => { setTimeout(resolve, strokes === spans[0] || strokes[0] === spans[0]![0] ? 30 : 5); }); now--; expect(lane).toBeLessThan(2); return [{ label: String(strokes[0]![0]), options: [] }]; };
  expect((await lookAlong(line, look, 2))!.map(({ label }) => label)).toEqual(spans.map((span) => String(span[0]![0])));
  expect(most).toBe(2);
  expect(await lookAlong(line, async (_, lane) => (lane ? null : []), 2)).toBeNull();
});
