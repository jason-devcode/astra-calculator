import { expect, test, type Page } from '@playwright/test';

const button = (page: Page) => page.getByRole('button', { name: /^Tema:/ });
const expectTheme = async (page: Page, mode: 'automático' | 'claro' | 'oscuro', look: 'light' | 'dark') => {
  await expect(button(page)).toHaveAccessibleName(`Tema: ${mode}`);
  await expect(button(page)).toHaveText({ automático: 'Auto', claro: 'Claro', oscuro: 'Oscuro' }[mode], { useInnerText: true });
  // El aviso de que el escritorio ha cambiado llega un momento después: hay que esperarlo.
  await expect.poll(() => page.evaluate(() => {
    const [r, g, b] = getComputedStyle(document.body).backgroundColor.match(/\d+/g)!.map(Number);
    return (r! + g! + b!) / 3 < 64 ? 'dark' : 'light';
  })).toBe(look);
};

test('empieza en automático y sigue al escritorio aunque cambie con la app abierta', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expectTheme(page, 'automático', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expectTheme(page, 'automático', 'light');
});

for (const [desktop, first, second] of [
  ['dark', ['claro', 'light'], ['oscuro', 'dark']],
  ['light', ['oscuro', 'dark'], ['claro', 'light']],
] as const) {
  test(`con escritorio ${desktop}, el primer toque siempre se nota y al tercero vuelve a automático`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: desktop });
    await page.goto('/');
    await button(page).click();
    await expectTheme(page, first[0], first[1]);
    await button(page).click();
    await expectTheme(page, second[0], second[1]);
    await button(page).click();
    await expectTheme(page, 'automático', desktop);
  });
}

test('cada modo se recuerda, y uno fijo ignora los cambios del escritorio', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await button(page).click();
  await page.reload();
  await expectTheme(page, 'claro', 'light');
  await button(page).click();
  await page.reload();
  await page.emulateMedia({ colorScheme: 'light' });
  await expectTheme(page, 'oscuro', 'dark');
});

test('volver a automático también se recuerda', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  for (let i = 0; i < 3; i++) await button(page).click();
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await expectTheme(page, 'automático', 'light');
});

test('una preferencia dañada no rompe la app', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  for (const broken of ['{', '"rosa"', '7']) {
    await page.evaluate((value) => localStorage.setItem('astra.shell.theme', value), broken);
    await page.reload();
    await expectTheme(page, 'automático', 'dark');
  }
});

test('el tema elegido se aplica antes de pintar, sin destello', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await button(page).click();
  // Sin los módulos de la app, lo único que puede fijar el tema es el script bloqueante.
  await page.route(/\.ts|_astro/, (route) => (route.request().resourceType() === 'script' ? route.abort() : route.continue()));
  await page.reload({ waitUntil: 'domcontentloaded' });
  expect(await page.evaluate(() => document.documentElement.dataset['theme'])).toBe('light');
});

test('tras cambiar el tema con el ratón, Intro no lo vuelve a cambiar', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await button(page).click();
  await page.keyboard.press('Enter');
  await expectTheme(page, 'claro', 'light');
});
