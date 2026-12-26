import { expect, test, type Page } from '@playwright/test';

const toggle = (page: Page) => page.getByRole('button', { name: 'Tema oscuro' });
const luminance = (page: Page) => page.evaluate(() => {
  const [r, g, b] = getComputedStyle(document.body).backgroundColor.match(/\d+/g)!.map(Number);
  return (r! + g! + b!) / 3;
});
const expectDark = async (page: Page, dark: boolean) => {
  await expect(toggle(page)).toHaveAttribute('aria-pressed', String(dark));
  expect(await luminance(page) < 64).toBe(dark);
};

test('empieza con el tema del sistema y lo sigue si cambia', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expectDark(page, true);
  await page.emulateMedia({ colorScheme: 'light' });
  await expectDark(page, false);
});

test('el botón cambia el tema y se recuerda aunque el sistema diga otra cosa', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expectDark(page, true);
  await toggle(page).click();
  await expectDark(page, false);
  await page.reload();
  await expectDark(page, false);
});

test('volver al tema del sistema hace que se siga de nuevo', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await toggle(page).click();
  await toggle(page).click();
  await page.emulateMedia({ colorScheme: 'light' });
  await expectDark(page, false);
});

test('el tema elegido se aplica antes de pintar, sin destello', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await toggle(page).click();
  // Sin los módulos de la app, lo único que puede fijar el tema es el script bloqueante.
  await page.route(/\.ts|_astro/, (route) => (route.request().resourceType() === 'script' ? route.abort() : route.continue()));
  await page.reload({ waitUntil: 'domcontentloaded' });
  expect(await page.evaluate(() => document.documentElement.dataset['theme'])).toBe('light');
});

test('tras cambiar el tema con el ratón, Intro no lo vuelve a cambiar', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await toggle(page).click();
  await page.keyboard.press('Enter');
  await expectDark(page, false);
});
