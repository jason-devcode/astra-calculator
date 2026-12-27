/** Las imágenes de las notas. Van aparte del texto: en localStorage caben unos 5 MB para toda la app. */
export interface Images {
  put(id: number, image: Blob): Promise<void>;
  get(id: number): Promise<Blob | undefined>;
  /** Borra las que no son de ninguna de esas notas. */
  keep(ids: ReadonlySet<number>): Promise<void>;
}

const STORE = 'images';

const done = <T>(request: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export function createImages(): Images {
  let opening: Promise<IDBDatabase> | undefined;
  const open = (): Promise<IDBDatabase> => opening ??= (() => {
    const request = indexedDB.open('astra.sheets', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    return done(request);
  })();
  const store = async (mode: IDBTransactionMode): Promise<IDBObjectStore> => (await open()).transaction(STORE, mode).objectStore(STORE);
  return {
    async put(id, image) {
      // Como bytes: algunos WebView no guardan bien un Blob.
      const bytes = await image.arrayBuffer();
      await done((await store('readwrite')).put({ bytes, type: image.type }, id));
    },
    async get(id) {
      const found = await done<{ bytes: ArrayBuffer; type: string } | undefined>((await store('readonly')).get(id));
      return found && new Blob([found.bytes], { type: found.type });
    },
    async keep(ids) {
      const images = await store('readwrite');
      for (const key of await done(images.getAllKeys())) if (!ids.has(key as number)) images.delete(key);
    },
  };
}
