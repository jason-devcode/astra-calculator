/** Todas las hojas en un .zip: para leerlas en cualquier sitio, y como ejemplos con los que entrenar un lector. */
import type { ZipFile } from '@/core/zip';
import type { Entry, Sheet } from './model';

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);
const nameOf = ({ id }: Entry, { type }: Blob): string => `images/${String(id).padStart(5, '0')}.${type === 'image/png' ? 'png' : 'jpg'}`;

/** `titleOf` da el nombre visible de una hoja, y `whenOf`, la fecha para leerla. */
export async function filesOf(sheets: readonly Sheet[], titleOf: (sheet: Sheet) => string, whenOf: (at: number) => string, imageOf: (id: number) => Promise<Blob | undefined>): Promise<ZipFile[]> {
  const images: ZipFile[] = [], notes: unknown[] = [], text: string[] = [];
  for (const sheet of sheets) {
    if (!sheet.entries.length) continue;
    text.push(`# ${titleOf(sheet)}`);
    for (const entry of sheet.entries) {
      const { calculation, note, at, reviewed } = entry, date = new Date(at).toISOString();
      const image = calculation?.pictured ? await imageOf(entry.id) : undefined, file = image && nameOf(entry, image);
      if (image && file) images.push({ name: file, bytes: new Uint8Array(await image.arrayBuffer()) });
      const { pictured: _, formula, ...rest } = calculation ?? {};
      notes.push({ id: entry.id, sheet: sheet.title, date, note, ...(calculation && { ...rest, reviewed: reviewed === true }), ...(file && { image: file }) });
      // Con `formula`, lo guardado es LaTeX.
      const shown = calculation && (formula ? `$$${calculation.expression}$$` : `${calculation.expression} ${calculation.result}`.trim());
      text.push([`## ${whenOf(at)}`, file && `![](${file})`, shown, note].filter(Boolean).join('\n\n'));
    }
  }
  return [{ name: 'notes.json', bytes: encode(JSON.stringify({ version: 1, notes }, null, 1)) }, { name: 'notes.md', bytes: encode(`${text.join('\n\n')}\n`) }, ...images];
}
