/** Un PDF de una página con una imagen JPEG que la llena. `width` y `height`, en puntos: 72 por pulgada. */
export function pdfOf(jpeg: Uint8Array, pixels: { width: number; height: number }, width: number, height: number): Uint8Array<ArrayBuffer> {
  // El formato no admite páginas de más de 200 pulgadas.
  const scale = Math.min(1, 14_400 / Math.max(width, height)), page = [width * scale, height * scale].map((side) => side.toFixed(2)).join(' ');
  const text = new TextEncoder(), parts: Uint8Array[] = [], starts: number[] = [];
  let size = 0;
  const write = (part: string | Uint8Array): void => { const bytes = typeof part === 'string' ? text.encode(part) : part; parts.push(bytes); size += bytes.length; };
  const object = (head: string, body?: Uint8Array): void => {
    starts.push(size);
    write(`${starts.length} 0 obj\n<<${head}${body ? ` /Length ${body.length}` : ''}>>\n`);
    if (body) { write('stream\n'); write(body); write('\nendstream\n'); }
    write('endobj\n');
  };
  write('%PDF-1.4\n');
  object('/Type /Catalog /Pages 2 0 R');
  object('/Type /Pages /Kids [3 0 R] /Count 1');
  object(`/Type /Page /Parent 2 0 R /MediaBox [0 0 ${page}] /Resources <</XObject <</Image 4 0 R>>>> /Contents 5 0 R`);
  object(`/Type /XObject /Subtype /Image /Width ${pixels.width} /Height ${pixels.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, jpeg);
  object('', text.encode(`q ${page.replace(' ', ' 0 0 ')} 0 0 cm /Image Do Q`));
  const table = size;
  write(`xref\n0 ${starts.length + 1}\n0000000000 65535 f \n${starts.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${starts.length + 1} /Root 1 0 R>>\nstartxref\n${table}\n%%EOF\n`);
  const file = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { file.set(part, at); at += part.length; }
  return file;
}
