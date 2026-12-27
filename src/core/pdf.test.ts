import { expect, it } from 'vitest';
import { pdfOf } from './pdf';

const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
const read = (file: Uint8Array) => new TextDecoder('latin1').decode(file);

it('el índice señala el principio de cada objeto, y la imagen va entera', () => {
  const file = pdfOf(jpeg, { width: 800, height: 400 }, 600, 300), text = read(file);
  const table = Number(/startxref\n(\d+)/.exec(text)![1]);
  expect(text.slice(table, table + 4)).toBe('xref');
  const starts = [...text.slice(table).matchAll(/^(\d{10}) 00000 n $/gm)].map(([, at]) => Number(at));
  expect(starts.map((at) => text.slice(at, at + 7))).toEqual(['1 0 obj', '2 0 obj', '3 0 obj', '4 0 obj', '5 0 obj']);
  const from = text.indexOf('stream\n') + 7;
  expect([...file.slice(from, from + jpeg.length)]).toEqual([...jpeg]);
  expect(text).toContain('/MediaBox [0 0 600.00 300.00]');
  expect(text).toContain('q 600.00 0 0 300.00 0 0 cm'); // llena la página
});
it('una página enorme se reduce sin deformarse', () => expect(read(pdfOf(jpeg, { width: 10, height: 10 }, 28_800, 14_400))).toContain('/MediaBox [0 0 14400.00 7200.00]'));
