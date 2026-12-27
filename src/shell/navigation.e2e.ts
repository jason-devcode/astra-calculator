import { expect, test, type Page } from '@playwright/test';

const active = (page: Page) => page.locator('[data-calculator]:not([hidden])').getAttribute('data-calculator');
const links = async (page: Page) => page.locator('#nav a').evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).hash.slice(1)));

test('el menú cambia de calculadora y al volver a abrir sigue la última', async ({ page }) => {
  await page.goto('/');
  const ids = await links(page);
  test.skip(ids.length < 2, 'con una sola no hay menú');
  await expect.poll(() => active(page)).toBe(ids[0]);
  await page.getByRole('button', { name: 'Cambiar de calculadora' }).click();
  await page.locator(`#nav a[href="#${ids.at(-1)}"]`).click();
  await expect.poll(() => active(page)).toBe(ids.at(-1));
  await expect(page.locator('#nav')).toBeHidden();
  await page.goto('about:blank');
  await page.goto('/'); // como al abrir la app: sin nada en la dirección
  await expect.poll(() => active(page)).toBe(ids.at(-1));
});

test('pulsar en el menú la calculadora que ya está abierta lo cierra', async ({ page }) => {
  await page.goto('/');
  const entry = page.locator('#nav a').first(), hash = (await entry.getAttribute('href'))!;
  await page.goto(`/${hash}`);
  await expect(page.locator('main:visible[data-mounted]')).toBeVisible();
  await page.getByRole('button', { name: 'Cambiar de calculadora' }).filter({ visible: true }).click();
  await entry.click();
  await expect(page.locator('#nav')).toBeHidden();
});

test('si la última ya no existe, abre la primera', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('astra.shell.calculator', '"borrada"'));
  await page.reload();
  const [first] = await links(page);
  await expect.poll(() => active(page)).toBe(first);
});

test('el título de cada calculadora se lee entero en el móvil más estrecho', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  for (const id of await links(page)) {
    await page.goto(`/#${id}`);
    await expect.poll(() => active(page)).toBe(id);
    expect(await page.locator('main:not([hidden]) h1').evaluate((el) => el.scrollWidth - el.clientWidth), id).toBeLessThanOrEqual(0);
  }
});

test('en el menú las opciones están separadas y la elegida se distingue de la señalada', async ({ page }) => {
  await page.goto('/');
  const ids = await links(page);
  test.skip(ids.length < 2, 'con una sola no hay menú');
  await page.getByRole('button', { name: 'Cambiar de calculadora' }).click();
  const items = page.locator('#nav a');
  const boxes = await items.evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
  for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.top - boxes[i - 1]!.bottom).toBeGreaterThanOrEqual(8);
  const color = (el: Element) => getComputedStyle(el).backgroundColor;
  const chosen = page.locator('#nav a[aria-current=page]');
  const other = page.locator('#nav a:not([aria-current])').first();
  const resting = await other.evaluate(color);
  await other.hover();
  const pointed = await other.evaluate(color);
  expect(new Set([resting, pointed, await chosen.evaluate(color)]).size).toBe(3);
});
