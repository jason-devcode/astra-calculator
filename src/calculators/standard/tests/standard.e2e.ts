import { expect, test, type Page } from '@playwright/test';

const root = '[data-calculator=standard]';
const value = (page: Page) => page.locator(`${root} .calc-value`);
const key = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto('/#standard');
  await expect(page.locator(root)).toHaveAttribute('data-mounted');
});

test('una propina, pulsando teclas', async ({ page }) => {
  for (const name of ['4', '8', 'Coma decimal', '5', 'Sumar', '1', '0', 'Porcentaje']) await key(page, name).click();
  await expect(page.locator(`${root} .calc-expression`)).toHaveText('48,5 + 10%');
  await key(page, 'Calcular').click();
  await expect(value(page)).toHaveText('53,35');
});

test('se maneja entera con el teclado físico', async ({ page }) => {
  await page.keyboard.type('2+3*4');
  await page.keyboard.press('Enter');
  await expect(value(page)).toHaveText('14');
  await page.keyboard.type('80-25%=');
  await expect(value(page)).toHaveText('60');
  await page.keyboard.type('9@+0,1=');
  await expect(value(page)).toHaveText('3,1');
});

test('explica el error y se recupera', async ({ page }) => {
  await page.keyboard.type('5/0=');
  await expect(page.getByRole('alert')).toHaveText('No se puede dividir por cero');
  await page.keyboard.type('8');
  await expect(value(page)).toHaveText('8');
});

test('en inglés cambian los nombres y los separadores', async ({ page }) => {
  await page.keyboard.type('1234.5');
  await page.getByRole('button', { name: /^Idioma:/ }).click();
  await expect(value(page)).toHaveText('1,234.5');
  await expect(key(page, 'Percentage')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Standard' })).toBeVisible();
});

test('al volver a abrir sigue la cuenta que estaba a medias, con el cursor en su sitio', async ({ page }) => {
  await page.keyboard.type('200+1.50');
  await page.keyboard.press('ArrowLeft');
  await page.reload();
  await expect(page.locator('[data-calculator=standard]')).toHaveAttribute('data-mounted');
  await expect(page.locator('[data-calculator=standard] .calc-expression')).toHaveText('200 +');
  await expect(value(page)).toHaveText('1,50');
  await expect(value(page).locator('.calc-before')).toHaveText('1,50'.slice(0, -1));
  await page.keyboard.press('Enter');
  await expect(value(page)).toHaveText('201,5');
});

test('una cuenta guardada que está dañada no impide abrir', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const broken of ['{', '7', '{"value":"1","tokens":["add","add"],"mode":"waiting","repeat":null}']) {
    await page.evaluate((text) => localStorage.setItem('astra.standard.session', text), broken);
    await page.reload();
    await expect(page.locator('[data-calculator=standard]')).toHaveAttribute('data-mounted');
    await expect(value(page)).toHaveText('0');
    await page.keyboard.type('1+1=');
    await expect(value(page)).toHaveText('2');
  }
  expect(errors).toEqual([]);
});

test('el historial sigue ahí al volver a abrir', async ({ page, isMobile }) => {
  await page.keyboard.type('200+10%=');
  await expect(value(page)).toHaveText('220');
  await page.reload();
  await expect(page.locator(root)).toHaveAttribute('data-mounted');
  if (isMobile) await key(page, 'Historial y memoria').click();
  await expect(page.getByRole('button', { name: '200 + 10% = 220' })).toBeVisible();
});

for (const [width, height] of [[320, 568], [412, 915], [740, 360], [1280, 800]] as const) {
  test(`cabe sin desbordar en ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.keyboard.type('0-1/3=');
    const problems = await page.evaluate((selector) => {
      const out: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(`${selector} button`)) {
        const r = el.getBoundingClientRect();
        if (r.width === 0) continue;
        const name = el.getAttribute('aria-label') ?? el.textContent;
        if (r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5 || r.left < -0.5) out.push(`${name} fuera`);
        if (r.width < 24 || r.height < 24) out.push(`${name} mide ${r.width.toFixed()}×${r.height.toFixed()}`);
        if (el.scrollWidth > el.clientWidth + 1) out.push(`${name} recorta su texto`);
      }
      const shown = document.querySelector<HTMLElement>(`${selector} .calc-value`)!;
      if (shown.scrollWidth > shown.clientWidth + 1 || shown.scrollHeight > shown.clientHeight + 1) out.push('valor recortado');
      return out;
    }, root);
    expect(problems).toEqual([]);
  });
}
