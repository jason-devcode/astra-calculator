import { expect, test, type Page } from '@playwright/test';

/** Textos visibles por debajo de 4,5:1 (WCAG AA) sobre su fondo real. */
const weakTexts = (page: Page) => page.evaluate(() => {
  const pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const rgba = (color: string) => {
    pixel.clearRect(0, 0, 1, 1);
    pixel.fillStyle = color;
    pixel.fillRect(0, 0, 1, 1);
    return [...pixel.getImageData(0, 0, 1, 1).data];
  };
  const light = (color: string) => {
    const [r, g, b] = rgba(color).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const background = (el: Element): string => {
    const color = getComputedStyle(el).backgroundColor;
    return rgba(color)[3] || !el.parentElement ? color : background(el.parentElement);
  };
  return [...document.querySelectorAll<HTMLElement>('main *')]
    .filter((el) => el.checkVisibility({ visibilityProperty: true }) && !el.closest(':disabled')
      && [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim()))
    .map((el) => {
      const [a, b] = [light(getComputedStyle(el).color), light(background(el))].sort((x, y) => y - x) as [number, number];
      return { text: el.textContent!.trim(), ratio: (a + 0.05) / (b + 0.05) };
    })
    .filter(({ ratio }) => ratio < 4.5)
    .map(({ text, ratio }) => `${text}: ${ratio.toFixed(2)}`);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`en tema ${colorScheme} todo el texto se lee, en cada calculadora`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 1280, height: 800 }); // con el panel lateral a la vista
    await page.goto('/');
    for (const id of await page.locator('#nav a').evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).hash.slice(1)))) {
      await page.goto(`/#${id}`);
      const root = page.locator(`[data-calculator="${id}"]`);
      await expect(root).toHaveAttribute('data-mounted');
      await page.keyboard.type('5+3=5+128');
      expect(await weakTexts(page), id).toEqual([]);
      const store = root.locator('[data-do="memory:store"]');
      if (await store.count()) await store.click();
      // Cada opción de cada selector a la vista, activa e inactiva.
      for (const option of await root.locator('.segmented > button').filter({ visible: true }).all()) {
        await option.click();
        await page.mouse.move(0, 0);
        expect(await weakTexts(page), id).toEqual([]);
      }
      await page.keyboard.type('5/0=');
      expect(await weakTexts(page), `${id}, con un error`).toEqual([]);
    }
  });
}
