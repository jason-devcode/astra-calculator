import { expect, test } from '@playwright/test';

test('todas las esquinas son casi rectas y con la misma medida', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('main:not([hidden]) [aria-pressed=true]').first()).toBeVisible();
  const radii = await page.evaluate(() => {
    const rounded = [...document.querySelectorAll<HTMLElement>('body *')].map((el) => getComputedStyle(el).borderTopLeftRadius).filter((r) => r !== '0px');
    return [...new Set(rounded)];
  });
  expect(radii).toHaveLength(1);
  expect(parseFloat(radii[0]!)).toBeGreaterThanOrEqual(2);
  expect(parseFloat(radii[0]!)).toBeLessThanOrEqual(5);
  // Ninguna tecla se queda en esquina viva.
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--corner').trim())).toBe(radii[0]);
  const sharp = await page.locator('.key, .segmented, .segmented > button, .icon-button, .nav-item').evaluateAll((all) => all.filter((el) => getComputedStyle(el).borderTopLeftRadius === '0px').length);
  expect(sharp).toBe(0);
});
