import { expect, it } from 'vitest';
import { crc32, zip } from './zip';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

it('la suma de control es la del estándar', () => expect(crc32(bytes('123456789')).toString(16)).toBe('cbf43926'));

// Lo mismo escrito por `zipfile` de Python, sin comprimir. Allí solo se marcan en UTF-8 los nombres que lo necesitan.
it('escribe el mismo archivo que otro programa', async () => {
  const file = zip([{ name: 'nótas.md', bytes: bytes('x²') }, { name: 'images/ñ.jpg', bytes: bytes('123456789') }], new Date(2026, 11, 26, 10, 20, 30));
  expect(Buffer.from(await file.arrayBuffer()).toString('base64')).toBe('UEsDBBQAAAgAAI9Sml2WhwB5AwAAAAMAAAAJAAAAbsOzdGFzLm1keMKyUEsDBBQAAAgAAI9Sml0mOfTLCQAAAAkAAAANAAAAaW1hZ2VzL8OxLmpwZzEyMzQ1Njc4OVBLAQIUABQAAAgAAI9Sml2WhwB5AwAAAAMAAAAJAAAAAAAAAAAAAAAAAAAAAABuw7N0YXMubWRQSwECFAAUAAAIAACPUppdJjn0ywkAAAAJAAAADQAAAAAAAAAAAAAAAAAqAAAAaW1hZ2VzL8OxLmpwZ1BLBQYAAAAAAgACAHIAAABeAAAAAAA=');
});
