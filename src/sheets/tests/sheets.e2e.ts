import { expect, test, type Page } from '@playwright/test';

const ready = (page: Page) => expect(page.locator('main[data-mounted]')).toBeVisible();
const sheets = (page: Page) => page.locator('#sheets');
const notes = (page: Page) => sheets(page).getByRole('textbox', { name: 'Nota', exact: true });

/** Abre el historial, que en pantallas anchas ya está a la vista. */
async function openHistory(page: Page): Promise<void> {
  const button = page.locator('main:visible .calc-read .calc-history-button');
  if (await button.isVisible()) await button.click();
}

async function openSheets(page: Page): Promise<void> {
  await openHistory(page);
  await page.locator('main:visible').getByRole('button', { name: 'Abrir las hojas' }).click();
  await expect(sheets(page)).toBeVisible();
}

/** Hace una cuenta y la guarda en la hoja. */
async function keep(page: Page, keys: string): Promise<void> {
  await page.keyboard.type(keys);
  await openHistory(page);
  await page.locator('main:visible').getByRole('button', { name: 'Guardar en la hoja' }).first().click();
}

test('una cuenta de cualquier calculadora se guarda con su nota y sigue ahí al volver a abrir', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  const ids = await page.locator('#nav a').evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).hash.slice(1)));
  let saved = 0, last = '';
  for (const id of ids) {
    await page.goto(`/#${id}`);
    await expect(page.locator(`[data-calculator="${id}"]`)).toHaveAttribute('data-mounted');
    if (await page.locator('main:visible .calc-history').count() === 0) continue; // no hace cuentas
    await keep(page, '6*7=');
    const title = await page.locator('main:visible h1').textContent();
    await page.getByRole('button', { name: 'Añadir nota' }).click();
    await expect(notes(page).first()).toBeFocused();
    await page.keyboard.type(`baldosas, ${id}`);
    saved++;
    last = id;
    await expect(page.locator('.sheets-entry')).toHaveCount(saved);
    const entry = page.locator('.sheets-entry').first();
    await expect(entry.locator('.sheets-calculation')).toHaveText('6 × 7 =42');
    await expect(entry.locator('footer')).toContainText(title!);
    await sheets(page).getByRole('button', { name: 'Cerrar' }).click();
  }
  await page.goto(`/#${last}`); // la última del menú puede no hacer cuentas
  await page.reload();
  await ready(page);
  await openSheets(page);
  await expect(page.locator('.sheets-entry')).toHaveCount(saved);
  await expect(notes(page).first()).toHaveValue(/^baldosas, /);
});

test('guardar no interrumpe: el aviso no tapa las teclas y se puede seguir calculando', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await keep(page, '6*7=');
  const toast = page.locator('.toast');
  await expect(toast).toContainText('Guardado en «Hoja sin nombre»');
  const { y, height } = (await toast.boundingBox())!;
  const keys = await page.locator('main:visible .calc-work').boundingBox();
  expect(y + height).toBeLessThanOrEqual(keys!.y);
  if (await page.locator('.calc-history:popover-open').count()) await page.keyboard.press('Escape');
  await page.keyboard.type('+1=');
  await expect(page.locator('main:visible .calc-number')).toHaveText('43');
  await expect(toast).toBeHidden({ timeout: 6000 });
});

test('escribir en una nota o en el nombre no pulsa teclas de la calculadora', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await page.keyboard.type('5');
  await openSheets(page);
  await sheets(page).getByRole('button', { name: 'Escribir una nota' }).click();
  await expect(notes(page)).toBeFocused();
  await page.keyboard.type('mide 12+3=15 m');
  await sheets(page).getByRole('textbox', { name: 'Nombre de la hoja' }).fill('Obra 99');
  await expect(notes(page)).toHaveValue('mide 12+3=15 m');
  await sheets(page).getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.locator('main:visible .calc-number')).toHaveText('5');
});

test('varias hojas: crear, cambiar, borrar y deshacer', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await openSheets(page);
  const panel = sheets(page);
  await panel.getByRole('textbox', { name: 'Nombre de la hoja' }).fill('Reforma');
  await panel.getByRole('button', { name: 'Escribir una nota' }).click();
  await page.keyboard.type('pedir presupuesto');
  await panel.getByRole('button', { name: 'Ver todas las hojas' }).click();
  await panel.getByRole('button', { name: 'Hoja nueva' }).click();
  await expect(panel.getByText('Guarda cuentas desde el historial')).toBeVisible();
  await panel.getByRole('button', { name: 'Ver todas las hojas' }).click();
  await panel.getByRole('button', { name: 'Reforma 1' }).click();
  await expect(notes(page)).toHaveValue('pedir presupuesto');
  await panel.getByRole('button', { name: 'Borrar de la hoja' }).click();
  await expect(notes(page)).toHaveCount(0);
  await panel.getByRole('button', { name: 'Deshacer' }).click();
  await expect(notes(page)).toHaveValue('pedir presupuesto');
  await panel.getByRole('button', { name: 'Borrar la hoja' }).click();
  await expect(panel.getByRole('textbox', { name: 'Nombre de la hoja' })).toHaveValue('');
  await panel.getByRole('button', { name: 'Deshacer' }).click();
  await expect(panel.getByRole('textbox', { name: 'Nombre de la hoja' })).toHaveValue('Reforma');
});

test('también se abre desde el menú y se traduce entero', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await keep(page, '2+2=');
  if (await page.locator('.calc-history:popover-open').count()) await page.keyboard.press('Escape');
  await page.locator('main:visible [data-lang-toggle]').click(); // de automático (español) a inglés
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByRole('button', { name: 'Switch calculator' }).click();
  await page.getByRole('button', { name: 'Sheets and notes' }).click();
  await expect(page.locator('#nav')).toBeHidden();
  await expect(sheets(page).getByPlaceholder('Untitled sheet')).toBeVisible();
  await expect(sheets(page).getByPlaceholder('Add a note…')).toBeVisible();
  await expect(sheets(page).getByRole('button', { name: 'Delete from sheet' })).toBeVisible();
});

test('si no queda espacio lo dice, en vez de perder la nota en silencio', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await openSheets(page);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => { throw new DOMException('lleno', 'QuotaExceededError'); };
  });
  await sheets(page).getByRole('button', { name: 'Escribir una nota' }).click();
  await expect(sheets(page).getByRole('alert').filter({ visible: true })).toHaveText('No se puede guardar: no queda espacio.');
});

test('cabe en el móvil más estrecho, en claro y en oscuro', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await ready(page);
  await keep(page, '123456789*987654321=');
  await page.getByRole('button', { name: 'Añadir nota' }).click();
  await page.keyboard.type('una nota larga que ocupa más de una línea en un móvil estrecho');
  expect(await sheets(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  const buttons = await sheets(page).locator('button:visible').evaluateAll((all) => all.map((el) => Math.min(el.clientWidth, el.clientHeight)));
  expect(Math.min(...buttons)).toBeGreaterThanOrEqual(44); // se aciertan con el dedo
});

test('en la app de Android el archivo llega entero, a trozos', async ({ page }) => {
  // Hace de `Files.kt`: cada trozo se lee por separado, como allí.
  await page.addInitScript(() => {
    const parts: string[] = [], calls: string[] = [];
    Object.assign(window, { parts, calls, AstraFiles: { begin: () => { parts.length = 0; }, append: (base64: string) => parts.push(atob(base64)), save: (...names: string[]) => calls.push(...names) } });
  });
  await page.goto('/');
  await ready(page);
  await openSheets(page);
  await sheets(page).getByRole('button', { name: 'Escribir una nota' }).click();
  await notes(page).first().fill('ñandú '.repeat(800));
  // Con muchas notas pasa de un trozo.
  await page.evaluate(() => {
    const key = 'astra.shell.sheets', state = JSON.parse(localStorage.getItem(key)!), [sheet] = state.sheets;
    sheet.entries = Array.from({ length: 60 }, (_, i) => ({ ...sheet.entries[0], id: i + 2 }));
    localStorage.setItem(key, JSON.stringify(state));
  });
  await page.reload();
  await ready(page);
  await openSheets(page);
  await sheets(page).getByRole('button', { name: 'Ver todas las hojas' }).click();
  await sheets(page).getByRole('button', { name: 'Exportar todo en un .zip' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).calls)).toEqual([expect.stringMatching(/^astra-.*\.zip$/), 'application/zip']);
  const { count, start, declared, size } = await page.evaluate(() => {
    const parts = (window as any).parts as string[], all = parts.join(''), end = all.length - 22, number = (at: number) => [0, 1, 2, 3].reduce((sum, i) => sum + all.charCodeAt(at + i) * 256 ** i, 0);
    return { count: parts.length, start: all.slice(0, 2), declared: number(end + 12) + number(end + 16) + 22, size: all.length };
  });
  expect(count).toBeGreaterThan(1);
  expect([start, declared]).toEqual(['PK', size]); // lo que el propio .zip dice que mide
});
