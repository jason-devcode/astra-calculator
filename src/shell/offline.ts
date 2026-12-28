/** Solo en la web publicada: la guarda para usarla sin conexión. Lo que hace está en `scripts/web/sw.js`. */
async function keepOffline(): Promise<void> {
  const { serviceWorker, storage } = navigator;
  await serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
  // De visita, los modelos se guardan al usarlos. Quien la instala espera tenerlo todo.
  if (!matchMedia('(display-mode: standalone)').matches) return;
  void storage.persist().catch(() => false); // que el sistema no borre las hojas para hacer sitio
  (await serviceWorker.ready).active!.postMessage('keep-all');
}

if ('serviceWorker' in navigator) keepOffline().catch((error: unknown) => console.warn('Sin copia para usar sin conexión', error));
