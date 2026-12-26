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
