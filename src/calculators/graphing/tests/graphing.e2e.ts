import { expect, test, type Page } from '@playwright/test';

const row = (page: Page, i: number) => page.locator('.graph-row').nth(i);
const field = (page: Page, i: number) => row(page, i).locator('.graph-text');
const reading = (page: Page) => page.locator('.graph-reading');

test.beforeEach(async ({ page }) => {
  await page.goto('/#graphing');
  await expect(page.locator('[data-calculator=graphing] canvas')).toBeVisible();
});

/** Lugar de la ventana donde cae un punto de la gráfica, con el zoom inicial de 20 px por unidad. */
async function place(page: Page, x: number, y: number, unit = 20): Promise<[number, number]> {
  const box = (await page.locator('.graph-plot').boundingBox())!;
  return [box.x + box.width / 2 + x * unit, box.y + box.height / 2 - y * unit];
}

/** Si alrededor de ese punto hay color de curva y no solo fondo o cuadrícula, que son grises azulados. */
async function painted(page: Page, x: number, y: number): Promise<boolean> {
  const [px, py] = await place(page, x, y);
  const shot = await page.screenshot({ clip: { x: px - 3, y: py - 3, width: 6, height: 6 } });
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    const probe = document.createElement('canvas').getContext('2d')!;
    probe.fillStyle = getComputedStyle(document.querySelector('.graph')!).getPropertyValue('--curve-0').trim();
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
    for (let i = 0; i < pixels.length; i += 4) {
      if (Math.abs(pixels[i]! - r!) + Math.abs(pixels[i + 1]! - g!) + Math.abs(pixels[i + 2]! - b!) < 12) return true;
    }
    return false;
  }, shot.toString('base64'));
}

test('dibuja cada función y ecuación donde toca, y nada donde no', async ({ page }) => {
  await field(page, 0).fill('x^2-3');
  await expect.poll(() => painted(page, 2, 1)).toBe(true);
  expect(await painted(page, -1, -2)).toBe(true);
  expect(await painted(page, 1.5, 1.5)).toBe(false);
  await field(page, 0).fill('x²+y²=9');
  await expect.poll(() => painted(page, 0, 3)).toBe(true);
  expect(await painted(page, -3, 0)).toBe(true);
  expect(await painted(page, 2, 1)).toBe(false);
  await field(page, 0).fill('x=2');
  await expect.poll(() => painted(page, 2, 2.5)).toBe(true);
  await row(page, 0).getByRole('button', { name: 'Mostrar u ocultar la curva' }).click();
  await expect.poll(() => painted(page, 2, 2.5)).toBe(false);
});

test('tocar la curva lee sus valores, y sus puntos notables atraen', async ({ page }) => {
  await field(page, 0).fill('x^2-4');
  await field(page, 0).blur();
  await page.mouse.click(...await place(page, 1, -3));
  await expect(reading(page)).toHaveText('x = 1   y = −3');
  await page.mouse.click(...await place(page, 2.2, 0.1));
  await expect(reading(page)).toHaveText('Raíz: x = 2   y = 0');
  await page.mouse.click(...await place(page, 0.1, -4.1));
  await expect(reading(page)).toHaveText(/^(Mínimo|Corte con el eje Y): x = 0 {3}y = −4$/);
  await page.mouse.click(...await place(page, 4, -2));
  await expect(reading(page)).toBeHidden();
});

test('una letra sin definir se crea como deslizador, y moverlo cambia la curva', async ({ page }) => {
  await field(page, 0).fill('a x');
  await expect(row(page, 0)).toContainText('«a» no está definido');
  await row(page, 0).getByRole('button', { name: 'Crear a' }).click();
  await expect(field(page, 1)).toHaveValue('a = 1');
  await expect.poll(() => painted(page, 2, 2)).toBe(true);
  await row(page, 1).getByRole('slider').fill('-1');
  await expect(field(page, 1)).toHaveValue('a = -1');
  await expect.poll(() => painted(page, 2, -2)).toBe(true);
  expect(await painted(page, 2, 2)).toBe(false);
});

test('un punto se arrastra y su fila se actualiza; lo demás mueve la gráfica', async ({ page }) => {
  await field(page, 0).fill('A = (1, 2)');
  await page.mouse.move(...await place(page, 1, 2));
  await page.mouse.down();
  await page.mouse.move(...await place(page, 3, -1), { steps: 5 });
  await page.mouse.up();
  await expect(field(page, 0)).toHaveValue('A = (3, -1)');
  await expect(page.locator('.graph-name')).toHaveText('A');
  const label = page.locator('.graph-name');
  const before = (await label.boundingBox())!;
  await page.mouse.move(...await place(page, -4, 3));
  await page.mouse.down();
  await page.mouse.move(...await place(page, -3, 3), { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await label.boundingBox())!.x - before.x)).toBe(20);
  await expect(field(page, 0)).toHaveValue('A = (3, -1)');
});

test('la rueda acerca hacia el puntero y el botón vuelve al centro', async ({ page }) => {
  const ticks = page.locator('.graph-tick-x');
  const before = await ticks.allTextContents();
  await page.mouse.move(...await place(page, 0, 0));
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, -240); // al emular un móvil, cada giro llega dividido por la densidad
  await expect.poll(async () => Math.max(...(await ticks.allTextContents()).map((text) => Number(text.replace('−', '-').replace(',', '.'))))).toBeLessThan(3);
  await page.getByRole('button', { name: 'Volver al centro' }).click();
  await expect.poll(() => ticks.allTextContents()).toEqual(before);
});

test('pellizcar amplía', async ({ page }) => {
  const ticks = page.locator('.graph-tick-x');
  await expect(ticks.first()).toBeVisible();
  const before = await ticks.allTextContents();
  await page.locator('.graph-plot').evaluate((plot) => {
    plot.setPointerCapture = () => {}; // los punteros de mentira no se pueden capturar
    const { left, top, width, height } = plot.getBoundingClientRect();
    const send = (type: string, pointerId: number, dx: number) => plot.dispatchEvent(new PointerEvent(type, {
      pointerId, pointerType: 'touch', button: type === 'pointermove' ? -1 : 0, clientX: left + width / 2 + dx, clientY: top + height / 2, bubbles: true,
    }));
    send('pointerdown', 1, -20);
    send('pointerdown', 2, 20);
    for (let d = 25; d <= 100; d += 5) {
      send('pointermove', 1, -d);
      send('pointermove', 2, d);
    }
    send('pointerup', 1, -100);
    send('pointerup', 2, 100);
  });
  await expect.poll(() => ticks.allTextContents()).not.toEqual(before);
  await expect(reading(page)).toBeHidden();
});

test('todo sigue ahí al volver a abrir', async ({ page }) => {
  await field(page, 0).fill('sin(x)');
  await field(page, 0).press('Enter');
  await expect(field(page, 1)).toBeFocused();
  await page.keyboard.type('f(x)+1');
  await page.getByRole('button', { name: 'Acercar' }).click();
  const ticks = await page.locator('.graph-tick-x').allTextContents();
  await page.reload();
  await expect(field(page, 0)).toHaveValue('sin(x)');
  await expect(field(page, 1)).toHaveValue('f(x)+1');
  await expect(row(page, 1)).toContainText('g(x) =');
  await expect.poll(() => page.locator('.graph-tick-x').allTextContents()).toEqual(ticks);
});

test('los símbolos se insertan donde está el cursor', async ({ page }) => {
  await field(page, 0).fill('2+1');
  await field(page, 0).press('ArrowLeft');
  await page.getByRole('button', { name: 'sin', exact: true }).click();
  await expect(field(page, 0)).toHaveValue('2+sin(1');
  await expect(field(page, 0)).toBeFocused();
});

test('una función se guarda en la hoja', async ({ page }) => {
  await field(page, 0).fill('x^2');
  await row(page, 0).getByRole('button', { name: 'Guardar en la hoja' }).click();
  await page.getByRole('button', { name: 'Añadir nota' }).click();
  await expect(page.locator('.sheets-calculation')).toHaveText('f(x) = x^2');
});

test('sin WebGL dibuja igual', async ({ page }) => {
  await field(page, 0).fill('x');
  await page.locator('[data-calculator=graphing] canvas').evaluate((canvas: HTMLCanvasElement) => canvas.getContext('webgl')!.getExtension('WEBGL_lose_context')!.loseContext());
  await expect.poll(() => painted(page, 2, 2)).toBe(true);
});

test('cambia de tema y de idioma sin recargar', async ({ page }) => {
  await field(page, 0).fill('x');
  await expect.poll(() => painted(page, 2, 2)).toBe(true);
  await page.locator('main:visible [data-theme-toggle]').click();
  await expect.poll(() => painted(page, 2, 2)).toBe(true); // con el color del otro tema
  await field(page, 0).fill('x+');
  await expect(row(page, 0)).toContainText('Falta algo al final');
  await page.locator('main:visible [data-lang-toggle]').click();
  await expect(row(page, 0)).toContainText('Something is missing at the end');
});

for (const [width, height] of [[320, 568], [390, 780], [780, 360], [1280, 800]] as const) {
  test(`cabe en ${width}×${height}, con sitio para la gráfica`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (let i = 0; i < 5; i++) {
      await field(page, i).fill(`x+${i}`);
      if (i < 4) await page.getByRole('button', { name: 'Añadir', exact: true }).click();
    }
    const plot = (await page.locator('.graph-plot').boundingBox())!;
    expect(plot.width * plot.height).toBeGreaterThan(width * height * 0.35);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    const line = await row(page, 0).evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(line).toBeLessThanOrEqual(0);
    expect((await field(page, 0).boundingBox())!.width).toBeGreaterThan(80);
  });
}

test('las curvas se distinguen del fondo en los dos temas', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const ratios = await page.locator('.graph').evaluate((el) => {
      const style = getComputedStyle(el);
      const light = (name: string) => {
        const n = parseInt(style.getPropertyValue(name).trim().slice(1), 16);
        const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! + 0.05;
      };
      const background = light('--digit');
      return [0, 1, 2, 3, 4, 5].map((i) => Math.max(light(`--curve-${i}`), background) / Math.min(light(`--curve-${i}`), background));
    });
    expect(Math.min(...ratios)).toBeGreaterThan(4.5);
  }
});
