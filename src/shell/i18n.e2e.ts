import { expect, test, type Page } from '@playwright/test';

const button = (page: Page) => page.getByRole('button', { name: /^(Idioma|Language):/ });
const lang = (page: Page) => page.evaluate(() => document.documentElement.lang);

for (const [locale, expected] of [['es-MX', 'es'], ['en-GB', 'en'], ['fr-FR', 'en']] as const) {
  test.describe(`sistema en ${locale}`, () => {
    test.use({ locale });
    test(`se detecta y descarga solo ${expected}`, async ({ page }) => {
      const files: string[] = [];
      page.on('request', (request) => /\/i18n\/\w+\.ts/.test(request.url()) && files.push(request.url().match(/i18n\/(\w+)\.ts/)![1]!));
      await page.goto('/');
      await expect(button(page)).toHaveText('Auto', { useInnerText: true });
      expect(await lang(page)).toBe(expected);
      await expect(page.locator('body')).toBeVisible();
      expect(files.length).toBeGreaterThan(0);
      expect(new Set(files)).toEqual(new Set([expected]));
    });
  });
}

test('se elige a mano, sin recargar, y se recuerda', async ({ page }) => {
  await page.goto('/');
  await expect(button(page)).toHaveAccessibleName('Idioma: automático');
  await page.evaluate(() => ((window as any).same = true));
  await button(page).click();
  await expect(button(page)).toHaveAccessibleName('Language: English');
  await expect(button(page)).toHaveText('EN', { useInnerText: true });
  expect(await page.evaluate(() => (window as any).same)).toBe(true);
  await page.reload();
  await expect(button(page)).toHaveAccessibleName('Language: English');
  await button(page).click();
  await expect(button(page)).toHaveAccessibleName('Idioma: español');
  await button(page).click();
  await expect(button(page)).toHaveAccessibleName('Idioma: automático');
});

test('en inglés no se ve español ni siquiera un instante', async ({ page }) => {
  await page.goto('/');
  await button(page).click();
  await expect(button(page)).toHaveAccessibleName('Language: English');
  await page.route(/i18n\/en\.ts/, () => {}); // el diccionario no llega nunca
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('main').first()).toBeHidden();
});
