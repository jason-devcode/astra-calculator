import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/#handwriting');
  await expect(page.locator('[data-calculator=handwriting] canvas')).toBeVisible();
  await expect(page.locator('.ink-status')).toBeEmpty(); // el lector ya está cargado
});

/** Escribe con el ratón. Cada trazo, sus puntos desde la esquina de la hoja. */
async function write(page: Page, ...strokes: [number, number][][]): Promise<void> {
  const box = (await page.locator('.ink-canvas').boundingBox())!;
  for (const stroke of strokes) {
    const [first, ...rest] = stroke.map(([x, y]) => [box.x + x, box.y + y] as const);
    await page.mouse.move(...first!);
    await page.mouse.down();
    for (const point of rest) await page.mouse.move(...point, { steps: 4 });
    await page.mouse.up();
  }
}
const seven = (x: number, y: number): [number, number][] => [[x, y], [x + 30, y], [x + 12, y + 48]];
const plus = (x: number, y: number): [number, number][][] => [[[x, y + 20], [x + 40, y + 20]], [[x + 20, y], [x + 20, y + 40]]];
const formula = (page: Page) => page.locator('.ink-formula');

test('lo escrito se lee debajo y se copia como LaTeX', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await expect(page.getByText('Escribe una fórmula aquí')).toBeVisible();
  await write(page, seven(30, 40), ...plus(85, 44), seven(150, 40));
  await expect(formula(page)).toHaveText('7+7');
  await expect(page.getByText('Escribe una fórmula aquí')).toBeHidden();
  await page.getByRole('button', { name: 'Copiar LaTeX' }).click();
  await expect(page.locator('.ink-status')).toHaveText('LaTeX copiado');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('7+7');
});

test('una raya entre dos números puestos en vertical es una fracción', async ({ page }) => {
  await write(page, seven(60, 20), [[40, 85], [115, 86]], seven(60, 105));
  await expect(formula(page).locator('.math-fraction')).toHaveText('77');
});

test('un símbolo se corrige tocándolo y eligiendo otro', async ({ page }) => {
  await write(page, seven(60, 40));
  await formula(page).getByRole('button', { name: '7' }).click();
  const others = page.getByRole('group', { name: 'Otras lecturas de este símbolo' }).locator('.key');
  await expect(others).toHaveCount(4);
  const other = (await others.nth(1).textContent())!;
  await others.nth(1).click();
  await expect(formula(page)).toHaveText(other);
  await expect(others).toHaveCount(0);
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(formula(page)).toHaveText('7');
});

test('se deshace, se tacha y se borra', async ({ page }) => {
  await write(page, seven(30, 40), seven(110, 40));
  await expect(formula(page)).toHaveText('77');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(formula(page)).toHaveText('7');
  await write(page, seven(110, 40));
  await write(page, Array.from({ length: 9 }, (_, i): [number, number] => [i % 2 ? 160 : 95, 40 + i * 6]));
  await expect(formula(page)).toHaveText('7');
  await page.getByRole('button', { name: 'Borrar todo' }).click();
  await expect(formula(page)).toBeEmpty();
  await expect(page.getByRole('button', { name: 'Copiar LaTeX' })).toBeDisabled();
});

test('lo escrito sigue ahí al volver a abrir', async ({ page }) => {
  await write(page, seven(30, 40));
  await expect(formula(page)).toHaveText('7');
  await page.reload();
  await expect(formula(page)).toHaveText('7');
});

test('cambia de idioma sin perder lo escrito', async ({ page }) => {
  await write(page, seven(30, 40));
  await page.locator('[data-calculator=handwriting] [data-lang-toggle]').click();
  await expect(page.getByRole('button', { name: 'Copy LaTeX' })).toBeVisible();
  await expect(formula(page)).toHaveText('7');
});

for (const [width, height] of [[320, 568], [390, 780], [780, 360], [1280, 800]] as const) {
  test(`cabe en ${width}×${height}, con sitio para escribir`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const canvas = (await page.locator('.ink-canvas').boundingBox())!;
    expect(canvas.height).toBeGreaterThan(height * 0.4);
    const copy = (await page.getByRole('button', { name: 'Copiar LaTeX' }).boundingBox())!;
    expect(copy.y + copy.height).toBeLessThanOrEqual(height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test('escribir y borrar muchas veces no acumula nodos', async ({ page }) => {
  const count = () => page.locator('[data-calculator=handwriting] *').count();
  await write(page, seven(30, 40));
  await expect(formula(page)).toHaveText('7');
  const before = await count();
  for (let i = 0; i < 10; i++) {
    await page.getByRole('button', { name: 'Borrar todo' }).click();
    await write(page, seven(30, 40));
  }
  await expect(formula(page)).toHaveText('7');
  expect(await count()).toBe(before);
});
