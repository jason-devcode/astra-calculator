/** Abre un `Confirm.astro` y espera la respuesta. Escape o cerrar es que no. */
export function confirm(dialog: HTMLDialogElement, body: string): Promise<boolean> {
  dialog.querySelector('.dialog-body')!.textContent = body;
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'accept'), { once: true });
  });
}
