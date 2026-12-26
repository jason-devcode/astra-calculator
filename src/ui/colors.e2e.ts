import { expect, test } from '@playwright/test';

for (const colorScheme of ['dark', 'light'] as const) {
  test(`en tema ${colorScheme}, el igual es azul y los números destacan de funciones y fondo`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    const visible = page.locator('main:not([hidden])');
    await expect(visible.locator('[aria-pressed=true]').first()).toBeVisible();
    const color = (selector: string) => visible.locator(selector).first().evaluate((el) =>
      getComputedStyle(el).backgroundColor.match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number]);
    const light = ([r, g, b]: number[]) => r! + g! + b!;
    expect(await color('.key-primary')).toEqual([0x31, 0x44, 0x7e]); // medido en la calculadora de Windows
    const [digit, functions, background] = [light(await color('.key-digit:enabled')), light(await color('.key:not(.key-digit, .key-primary)')),
      light(await page.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor.match(/\d+/g)!.map(Number)))];
    // De la tecla de número al fondo, siempre en el mismo sentido y con pasos que se notan.
    const steps = colorScheme === 'dark' ? [background - functions, functions - digit] : [functions - background, digit - functions];
    for (const step of steps) expect(step).toBeGreaterThanOrEqual(24);
  });
}

test('la tecla de signo es +/− y del color de los números', async ({ page }) => {
  await page.goto('/');
  const sign = page.getByRole('button', { name: 'Cambiar signo' });
  const digit = page.locator('main:not([hidden]) .key-digit:enabled').first();
  await expect(sign).toBeVisible();
  const background = (el: Element) => getComputedStyle(el).backgroundColor;
  expect(await sign.evaluate(background)).toBe(await digit.evaluate(background));
  // Cuatro trazos: los dos del más, la barra y el menos.
  expect((await sign.locator('path').getAttribute('d'))!.match(/M/g)).toHaveLength(4);
});
