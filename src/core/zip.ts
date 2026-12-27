/** Escribe un .zip sin comprimir: las imágenes ya vienen comprimidas y el resto es texto corto. */
export interface ZipFile { readonly name: string; readonly bytes: Uint8Array }

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = TABLE[(crc ^ byte) & 255]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Números del formato, del byte menor al mayor: cada uno con cuántos bytes ocupa. */
const pack = (...fields: readonly (readonly [size: 2 | 4, value: number])[]): Uint8Array =>
  Uint8Array.from(fields.flatMap(([size, value]) => Array.from({ length: size }, (_, i) => (value >>> (8 * i)) & 255)));

const VERSION = 20, UTF8 = 0x800;

export function zip(files: readonly ZipFile[], now = new Date()): Blob {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const day = (Math.max(now.getFullYear() - 1980, 0) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const body: Uint8Array[] = [], index: Uint8Array[] = [];
  let at = 0, indexed = 0;
  for (const { name, bytes } of files) {
    const title = new TextEncoder().encode(name);
    const common = [[2, VERSION], [2, UTF8], [2, 0], [2, time], [2, day], [4, crc32(bytes)], [4, bytes.length], [4, bytes.length], [2, title.length], [2, 0]] as const;
    const entry = pack([4, 0x02014b50], [2, VERSION], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]);
    const head = pack([4, 0x04034b50], ...common);
    body.push(head, title, bytes);
    index.push(entry, title);
    at += head.length + title.length + bytes.length;
    indexed += entry.length + title.length;
  }
  const end = pack([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, indexed], [4, at], [2, 0]);
  return new Blob([...body, ...index, end] as BlobPart[], { type: 'application/zip' });
}
