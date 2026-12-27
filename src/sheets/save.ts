/** Entrega un archivo al usuario. */

/** Lo pone `Files.kt` en la app de Android, que no descarga lo que crea la propia página. El archivo pasa a trozos, en base64. */
interface AndroidFiles { begin(): void; append(base64: string): void; save(name: string, type: string): void }
declare global { interface Window { AstraFiles?: AndroidFiles } }

/** Múltiplo de 3: así cada trozo en base64 acaba sin relleno y se puede leer solo. */
const CHUNK = 3 * 65_536;

const base64Of = (bytes: Uint8Array): string => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
};

export async function saveFile(file: Blob, name: string): Promise<void> {
  const android = window.AstraFiles;
  if (android) {
    android.begin();
    for (let at = 0; at < file.size; at += CHUNK) android.append(base64Of(new Uint8Array(await file.slice(at, at + CHUNK).arrayBuffer())));
    return android.save(name, file.type);
  }
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}
