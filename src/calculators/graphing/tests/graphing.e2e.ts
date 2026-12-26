import { expect, test, type Page } from '@playwright/test';

const row = (page: Page, i: number) => page.locator('.graph-row').nth(i);
const field = (page: Page, i: number) => row(page, i).locator('.graph-text');
/** En pantallas pequeñas solo se ve la fila que se edita. */
async function showAll(page: Page): Promise<void> {
  const list = page.getByRole('button', { name: 'Ver todas las filas' });
  if (await list.isVisible() && await list.getAttribute('aria-pressed') === 'false') await list.click();
}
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
  const eye = row(page, 0).getByRole('button', { name: 'Mostrar u ocultar la curva' });
  await eye.click();
  await expect.poll(() => painted(page, 2, 2.5)).toBe(false);
  await expect(eye).toHaveAttribute('aria-pressed', 'false');
  await expect(eye.locator('svg:visible')).toHaveCount(1);
  await eye.click();
  await expect.poll(() => painted(page, 2, 2.5)).toBe(true);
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

test('los límites y el paso de una variable se eligen y se guardan', async ({ page }) => {
  await field(page, 0).fill('a = 4');
  const slider = row(page, 0).getByRole('slider');
  await row(page, 0).getByRole('button', { name: 'Límites y paso' }).click();
  const set = async (name: string, value: string) => {
    await row(page, 0).getByLabel(name, { exact: true }).fill(value);
    await row(page, 0).getByLabel(name, { exact: true }).press('Enter');
  };
  await set('Desde', '0');
  await set('Paso', '0,5');
  await set('Hasta', '2'); // deja fuera el 4: el valor entra en los límites
  await expect(field(page, 0)).toHaveValue('a = 2');
  await set('Desde', '9'); // mayor que el final: no vale
  await expect(row(page, 0).getByLabel('Desde', { exact: true })).toHaveValue('0');
  await slider.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(field(page, 0)).toHaveValue('a = 1.5');
  await page.reload();
  expect(await slider.evaluate((el: HTMLInputElement) => [el.min, el.max, el.step])).toEqual(['0', '2', '0.5']);
});

test('animar lleva el valor de un límite al otro y vuelve, hasta pausarlo', async ({ page }) => {
  test.setTimeout(40_000);
  await field(page, 0).fill('a x');
  await row(page, 0).getByRole('button', { name: 'Crear a' }).click();
  await row(page, 1).getByRole('button', { name: 'Límites y paso' }).click();
  for (const [name, value] of [['Desde', '0'], ['Hasta', '3'], ['Paso', '1']] as const) {
    await row(page, 1).getByLabel(name, { exact: true }).fill(value);
    await row(page, 1).getByLabel(name, { exact: true }).press('Enter');
  }
  await page.evaluate(() => {
    const input = document.querySelectorAll<HTMLInputElement>('.graph-text')[1]!;
    const seen = ((window as any).seen = [input.value]);
    const watch = () => {
      if (input.value !== seen.at(-1)) seen.push(input.value);
      requestAnimationFrame(watch);
    };
    watch();
  });
  const play = row(page, 1).getByRole('button', { name: 'Animar el valor' });
  await play.click();
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => (window as any).seen.length), { timeout: 20_000 }).toBeGreaterThanOrEqual(8);
  await play.click();
  const seen: string[] = await page.evaluate(() => (window as any).seen);
  expect(seen.slice(0, 8)).toEqual([1, 2, 3, 2, 1, 0, 1, 2].map((n) => `a = ${n}`));
  const stopped = await field(page, 1).inputValue();
  await page.waitForTimeout(2000); // más de lo que tarda en cambiar de paso
  await expect(field(page, 1)).toHaveValue(stopped);
  await page.reload(); // lo que se saltó durante la animación se guarda al pausar
  await expect(field(page, 1)).toHaveValue(stopped);
});

test('borrar algo que otras filas usan pregunta antes, y se van juntas', async ({ page }) => {
  for (const [i, text] of ['a = 2', 'a x', 'g(x) + 1', 'x^2'].entries()) {
    if (i > 0) await page.getByRole('button', { name: 'Añadir', exact: true }).click();
    await field(page, i).fill(text);
  }
  await showAll(page);
  const dialog = page.getByRole('dialog', { name: 'Otras filas dependen de esta' });
  await row(page, 0).getByRole('button', { name: 'Quitar' }).click();
  await expect(dialog).toContainText('g(x) = a x');
  await expect(dialog).toContainText('h(x) = g(x) + 1');
  await expect(dialog).not.toContainText('x^2');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(row(page, 1)).toBeVisible(); // al cancelar no se borra nada
  await row(page, 0).getByRole('button', { name: 'Quitar' }).click();
  await dialog.getByRole('button', { name: 'Borrar todas' }).click();
  await expect(page.locator('.graph-row:visible')).toHaveCount(1);
  await expect(field(page, 3)).toHaveValue('x^2');
  await row(page, 3).getByRole('button', { name: 'Quitar' }).click(); // nadie la usa: sin preguntas
  await expect(dialog).toBeHidden();
  await expect(field(page, 0)).toHaveValue('');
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

test('la rueda acerca hacia el puntero y el botón recupera el zoom y el centro originales', async ({ page }) => {
  const ticks = page.locator('.graph-tick-x');
  const before = await ticks.allTextContents();
  await page.mouse.move(...await place(page, 0, 0));
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, -240); // al emular un móvil, cada giro llega dividido por la densidad
  await expect.poll(async () => Math.max(...(await ticks.allTextContents()).map((text) => Number(text.replace('−', '-').replace(',', '.'))))).toBeLessThan(3);
  await page.getByRole('button', { name: 'Volver a la vista original' }).click();
  await expect.poll(() => ticks.allTextContents()).toEqual(before);
});

test('pellizcar con dos dedos amplía hacia donde están, y con uno se arrastra', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'necesita pantalla táctil');
  await field(page, 0).fill('A = (2, 2)');
  await field(page, 0).blur();
  const name = page.locator('.graph-name');
  await expect(name).toBeVisible();
  const [cx, cy] = await place(page, 2, 2);
  const touch = await page.context().newCDPSession(page);
  const send = (type: string, ...points: [number, number][]) =>
    touch.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const before = (await name.boundingBox())!;
  // Dedos arriba y abajo del punto A: al separarlos, A no se mueve y el eje se aleja.
  await send('touchStart', [cx, cy - 30]);
  await send('touchStart', [cx, cy - 30], [cx, cy + 30]);
  for (let d = 35; d <= 90; d += 5) await send('touchMove', [cx, cy - d], [cx, cy + d]);
  await send('touchEnd');
  const unit = () => page.evaluate(() => (JSON.parse(localStorage.getItem('astra.graphing.window')!) as { ux: number }).ux);
  await expect.poll(unit).toBeCloseTo(0.05 / 3, 2);
  const after = (await name.boundingBox())!;
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(4);
  const zoomed = await unit();
  await send('touchStart', [cx - 60, cy]);
  for (let d = 0; d <= 40; d += 5) await send('touchMove', [cx - 60 - d, cy]);
  await send('touchEnd');
  await expect.poll(async () => Math.round((await name.boundingBox())!.x - after.x)).toBeLessThan(-30);
  expect(await unit()).toBe(zoomed);
});

test('a pantalla completa solo queda la gráfica, y Escape vuelve', async ({ page }) => {
  const plot = page.locator('.graph-plot');
  const viewport = await page.evaluate(() => innerWidth * innerHeight);
  await page.getByRole('button', { name: 'Pantalla completa' }).click();
  await expect(page.locator('.graph-panel')).toBeHidden();
  await expect(page.locator('main:visible h1')).toBeHidden();
  await expect.poll(async () => { const { width, height } = (await plot.boundingBox())!; return width * height; }).toBeGreaterThanOrEqual(viewport);
  await page.keyboard.press('Escape');
  await expect(page.locator('.graph-panel')).toBeVisible();
  await expect(page.locator('main:visible h1')).toBeVisible();
});

test('el panel se oculta y se recuerda oculto', async ({ page }) => {
  const before = (await page.locator('.graph-plot').boundingBox())!;
  await page.getByRole('button', { name: 'Mostrar u ocultar las funciones' }).click();
  await expect(page.locator('.graph-panel')).toBeHidden();
  const after = (await page.locator('.graph-plot').boundingBox())!;
  expect(after.width * after.height).toBeGreaterThan(before.width * before.height * 1.2);
  expect(after.y + after.height).toBeCloseTo(page.viewportSize()!.height, 0);
  expect(after.width).toBeCloseTo(page.viewportSize()!.width, 0);
  await page.reload();
  await expect(page.locator('[data-calculator=graphing] canvas')).toBeVisible();
  await expect(page.locator('.graph-panel')).toBeHidden();
  await page.getByRole('button', { name: 'Mostrar u ocultar las funciones' }).click();
  await expect(page.locator('.graph-panel')).toBeVisible();
});

test('la fórmula se compone mientras se escribe y sustituye al texto al salir', async ({ page }) => {
  const math = row(page, 0).locator('.graph-math');
  await field(page, 0).focus();
  await page.keyboard.type('(x+1)/');
  await expect(math.locator('.math-fraction')).toBeVisible();
  await expect(math.locator('.math-hole')).toBeVisible();
  await page.keyboard.type('sqrt(x');
  await expect(math.locator('.math-fraction .math-root')).toBeVisible();
  await expect(math.locator('.math-hole')).toHaveCount(0);
  // Se escribe en la propia fórmula: no hay otra línea con el texto.
  await expect(field(page, 0)).toHaveCSS('opacity', '0');
  await expect(field(page, 0)).toHaveValue('(x+1)/(sqrt(x))');
  expect((await row(page, 0).boundingBox())!.height).toBeLessThan((await math.boundingBox())!.height + 12);
  await field(page, 0).blur();
  await math.click();
  await expect(field(page, 0)).toBeFocused();
});

test('un exponente se vacía, se rellena de nuevo y, vacío, se quita', async ({ page }) => {
  const math = row(page, 0).locator('.graph-math');
  await field(page, 0).focus();
  await page.keyboard.type('5+x^23');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await expect(math.locator('.math-power .math-hole')).toBeVisible();
  await page.keyboard.type('4');
  await expect(field(page, 0)).toHaveValue('5+x^(4)');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await expect(math.locator('.math-power')).toHaveCount(0);
  await expect(field(page, 0)).toHaveValue('5+x');
});

test('lo que no se entiende se ve y se corrige como texto', async ({ page }) => {
  await field(page, 0).fill('x+)');
  await expect(field(page, 0)).toHaveCSS('opacity', '1');
  await field(page, 0).press('Backspace');
  await page.keyboard.type('2');
  await expect(field(page, 0)).toHaveValue('x+2');
  await expect(field(page, 0)).toHaveCSS('opacity', '0');
});

test('se selecciona arrastrando o con el teclado, sin partir una fracción', async ({ page }) => {
  const math = row(page, 0).locator('.graph-math');
  await field(page, 0).fill('7+(x+1)/(2)');
  const box = async (text: string) => (await math.locator('.math-text', { hasText: new RegExp(`^${text}$`) }).first().boundingBox())!;
  const [one, seven] = [await box('1'), await box('7')];
  await page.mouse.move(one.x + one.width - 1, one.y + one.height / 2);
  await page.mouse.down();
  await page.mouse.move(seven.x + seven.width - 1, seven.y + seven.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(math.locator('.math-selected .math-fraction, .math-selected.math-fraction')).toHaveCount(1);
  await expect(math.locator('.math-caret')).toHaveCount(0);
  await page.keyboard.type('x');
  await expect(field(page, 0)).toHaveValue('7x');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.type('/2'); // lo seleccionado pasa a ser el numerador
  await expect(field(page, 0)).toHaveValue('(7x)/(2)');
});

test('se toca una parte de la fórmula para editarla ahí', async ({ page }) => {
  const math = row(page, 0).locator('.graph-math');
  await field(page, 0).fill('(x+1)/(x-23)+7');
  await field(page, 0).blur();
  const part = (text: string) => math.locator('.math-text', { hasText: new RegExp(`^${text}$`) });
  const tap = async (text: string, side: 'left' | 'right') => {
    const { x, y, width, height } = (await part(text).boundingBox())!;
    await page.mouse.click(side === 'left' ? x + 1 : x + width - 1, y + height / 2);
  };
  await tap('1', 'right'); // en el numerador
  await page.keyboard.press('Backspace');
  await page.keyboard.type('5');
  await expect(field(page, 0)).toHaveValue('(x+5)/(x-23)+7');
  await tap('23', 'right'); // en el denominador
  await page.keyboard.press('ArrowLeft'); // entre el 2 y el 3
  await page.keyboard.type('9');
  await expect(field(page, 0)).toHaveValue('(x+5)/(x-293)+7');
  // El cursor se ve dentro de la fórmula, en el mismo sitio.
  const caret = (await math.locator('.math-caret').boundingBox())!;
  const number = (await part('293').boundingBox())!;
  expect(caret.x).toBeGreaterThan(number.x + number.width * 0.5);
  expect(caret.x).toBeLessThan(number.x + number.width * 0.85);
  await tap('7', 'left');
  await page.keyboard.type('4');
  await expect(field(page, 0)).toHaveValue('(x+5)/(x-293)+47');
  const box = (await math.boundingBox())!;
  await page.mouse.click(box.x + box.width - 4, box.y + box.height / 2); // al final de todo
  await page.keyboard.type('x');
  await expect(field(page, 0)).toHaveValue('(x+5)/(x-293)+47x');
  // Fuera del paréntesis, el cursor sale de la fracción aunque el paréntesis no se dibuje.
  await field(page, 0).fill('1/(x+1)');
  const inside = (await math.locator('.math-fraction').boundingBox())!;
  await expect.poll(async () => (await math.locator('.math-caret').boundingBox())?.height).toBeGreaterThan(inside.height * 0.9);
  await field(page, 0).press('ArrowLeft');
  await expect.poll(async () => (await math.locator('.math-caret').boundingBox())?.height).toBeLessThan(inside.height * 0.7);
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
  await showAll(page);
  await expect(row(page, 1)).toContainText('g(x) =');
  await expect.poll(() => page.locator('.graph-tick-x').allTextContents()).toEqual(ticks);
});

test('el teclado por pestañas escribe una fórmula con huecos y paréntesis ya cerrados', async ({ page }) => {
  const press = async (...keys: string[]) => {
    for (const key of keys) await page.locator('.graph-bar, .graph-keys:visible').getByRole('button', { name: key, exact: true }).click();
  };
  await press('(', 'x', '+', '1', ')', '÷', '2', ')', '+', 'f(x)', 'sin', '123', 'π', 'x', 'Mover el cursor a la derecha', '−', '5');
  await expect(field(page, 0)).toHaveValue('(x+1)/(2)+sin(πx)-5');
  await expect(field(page, 0)).toBeFocused();
  await press('Borrar', 'Borrar');
  await expect(field(page, 0)).toHaveValue('(x+1)/(2)+sin(πx)');
  await expect(row(page, 0).locator('.graph-math .math-fraction')).toBeVisible();
  await press('Fila nueva', 'abc', 'Mayúsculas', 'a', '=', '(', '123', '1', ',', '2');
  await expect(field(page, 1)).toHaveValue('A=(1, 2)');
  await expect(page.locator('.graph-name')).toHaveText('A');
});

test('cada fila enseña el color de su curva y su fórmula ocupa el ancho libre', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await field(page, 0).fill('x');
  await page.getByRole('button', { name: 'Añadir', exact: true }).click();
  await field(page, 1).fill('1');
  await showAll(page);
  const colors: string[] = [];
  for (const i of [0, 1]) {
    const mark = row(page, i).locator('.graph-swatch span');
    expect((await mark.boundingBox())!.width).toBeGreaterThanOrEqual(16);
    colors.push(await mark.evaluate((el) => getComputedStyle(el).backgroundColor));
    const { width } = (await row(page, i).boundingBox())!;
    const others = await row(page, i).locator('.graph-line > :not(.graph-field):visible').evaluateAll((all) => all.reduce((sum, el) => sum + el.getBoundingClientRect().width, 0));
    expect((await row(page, i).locator('.graph-field').boundingBox())!.width).toBeGreaterThan(width - others - 20);
  }
  expect(new Set([...colors, 'rgba(0, 0, 0, 0)']).size).toBe(3);
});

test('en pantallas pequeñas se ve la fila que se edita, y las demás al desplegar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await field(page, 0).fill('x');
  await page.getByRole('button', { name: 'Añadir', exact: true }).click();
  await field(page, 1).fill('x^2');
  await expect(row(page, 0)).toBeHidden();
  await expect(page.locator('.graph-keys:visible')).toHaveCount(1);
  await showAll(page);
  await expect(row(page, 0)).toBeVisible();
  await expect(row(page, 1)).toBeVisible();
  await expect(page.locator('.graph-keys:visible')).toHaveCount(0);
  await row(page, 0).locator('.graph-math').click(); // tocar una fila la edita
  await expect(field(page, 0)).toBeFocused();
  await expect(row(page, 1)).toBeHidden();
});

test('una función se guarda en la hoja', async ({ page }) => {
  await field(page, 0).fill('x^2');
  await row(page, 0).getByRole('button', { name: 'Guardar en la hoja' }).click();
  await page.getByRole('button', { name: 'Añadir nota' }).click();
  await expect(page.locator('.sheets-calculation')).toHaveText('f(x) = x^2');
});

test.describe('ajustes', () => {
  const open = (page: Page) => page.getByRole('button', { name: 'Ajustes de la gráfica' }).click();
  const panel = (page: Page) => page.locator('#graph-settings');
  const close = (page: Page) => panel(page).getByRole('button', { name: 'Cerrar' }).click();

  test('los puntos notables se ocultan y así sigue al volver', async ({ page }) => {
    await field(page, 0).fill('x^2-4');
    await field(page, 0).blur();
    await open(page);
    await panel(page).getByRole('button', { name: 'Puntos notables' }).click();
    await close(page);
    await page.mouse.click(...await place(page, 2.1, 0.41));
    await expect(reading(page)).toHaveText(/^x = 2,1/); // ya no atrae la raíz
    await page.reload();
    await open(page);
    await expect(panel(page).getByRole('button', { name: 'Puntos notables' })).toHaveAttribute('aria-pressed', 'false');
    await panel(page).getByRole('button', { name: 'Ajustes iniciales' }).click();
    await expect(panel(page).getByRole('button', { name: 'Puntos notables' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('el rango de cada eje se escribe y la gráfica lo cumple', async ({ page }) => {
    await field(page, 0).fill('A = (100, 0.5)');
    await open(page);
    const input = (axis: string, name: string) => panel(page).getByRole('group', { name: axis }).getByLabel(name);
    await input('Eje X', 'Hasta').fill('200');
    await input('Eje X', 'Hasta').press('Enter');
    await input('Eje X', 'Desde').fill('0');
    await input('Eje X', 'Desde').press('Enter');
    await input('Eje Y', 'Desde').fill('0');
    await input('Eje Y', 'Desde').press('Tab');
    await input('Eje Y', 'Hasta').fill('1');
    await input('Eje Y', 'Hasta').press('Enter');
    await expect(input('Eje X', 'Desde')).toHaveValue('0');
    await expect(input('Eje Y', 'Hasta')).toHaveValue('1');
    await input('Eje X', 'Desde').fill('999'); // mayor que el final: no vale
    await input('Eje X', 'Desde').press('Enter');
    await expect(input('Eje X', 'Desde')).toHaveValue('0');
    await close(page);
    const plot = (await page.locator('.graph-plot').boundingBox())!;
    const label = (await page.locator('.graph-name').boundingBox())!;
    expect(Math.abs(label.x - 8 - (plot.x + plot.width / 2))).toBeLessThan(3); // A queda en el centro
    expect(Math.abs(label.y + 22 - (plot.y + plot.height / 2))).toBeLessThan(6);
  });

  test('unidad, nombres, números y grosor cambian el dibujo', async ({ page }) => {
    await field(page, 0).fill('x');
    await open(page);
    const x = panel(page).getByRole('group', { name: 'Eje X' });
    await x.getByRole('button', { name: 'π', exact: true }).click();
    await expect(page.locator('.graph-tick-x', { hasText: /^2?π$/ }).first()).toBeAttached();
    await x.getByLabel('Unidad').fill('foo');
    await expect(x.getByRole('alert')).toBeVisible();
    await x.getByLabel('Unidad').fill('');
    await expect(x.getByRole('alert')).toBeHidden();
    await x.getByLabel('Nombre').fill('tiempo');
    await expect(page.locator('.graph-axis-x')).toHaveText('tiempo');
    await panel(page).getByRole('button', { name: 'Números de los ejes' }).click();
    await expect(page.locator('.graph-tick-x')).toHaveCount(0);
    await panel(page).getByLabel('Grosor de las curvas').fill('8');
    await close(page);
    await expect.poll(() => painted(page, 2.3, 2)).toBe(true); // a 6 px de la recta: solo llega siendo gruesa
  });
});

test('la gráfica entera se guarda en una hoja y se vuelve a abrir desde cualquier calculadora', async ({ page }) => {
  await field(page, 0).fill('a x');
  await row(page, 0).getByRole('button', { name: 'Crear a' }).click();
  await row(page, 1).getByRole('slider').fill('3');
  await page.getByRole('button', { name: 'Acercar' }).click();
  const ticks = await page.locator('.graph-tick-x').allTextContents();
  await page.getByRole('button', { name: 'Guardar la gráfica en la hoja' }).click();
  await page.getByRole('button', { name: 'Añadir nota' }).click();
  await page.keyboard.type('rectas por el origen');
  await expect(page.locator('.sheets-calculation span')).toHaveText('f(x) = a x\na = 3');
  await page.locator('#sheets').getByRole('button', { name: 'Cerrar' }).click();

  // Cambiada y sin guardar: pregunta, y al cancelar no toca nada.
  await row(page, 1).getByRole('slider').fill('1');
  const reopen = async () => {
    await page.locator('main:visible').getByRole('button', { name: 'Abrir las hojas' }).last().click();
    await page.locator('#sheets').getByRole('button', { name: 'Abrir', exact: true }).click();
  };
  const dialog = page.getByRole('dialog', { name: '¿Abrir la gráfica guardada?' });
  await reopen();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(field(page, 1)).toHaveValue('a = 1');
  await reopen();
  await dialog.getByRole('button', { name: 'Abrir' }).click();
  await expect(field(page, 1)).toHaveValue('a = 3');
  await expect.poll(() => page.locator('.graph-tick-x').allTextContents()).toEqual(ticks);

  // Desde el menú, estando en otra calculadora.
  const other = await page.locator('#nav a').evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).hash).find((hash) => hash !== '#graphing'));
  test.skip(!other, 'no hay otra calculadora');
  await page.goto(`/${other}`);
  await expect(page.locator(`[data-calculator="${other!.slice(1)}"]`)).toHaveAttribute('data-mounted');
  await page.getByRole('button', { name: 'Cambiar de calculadora' }).click();
  await page.getByRole('button', { name: 'Hojas y notas' }).click();
  await page.locator('#sheets').getByRole('button', { name: 'Abrir', exact: true }).click();
  await expect(page.locator('[data-calculator=graphing]')).toHaveAttribute('data-mounted');
  await expect(dialog).toBeHidden(); // es la misma que ya había: nada que perder
  await expect(field(page, 1)).toHaveValue('a = 3');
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
  await expect(row(page, 0)).toContainText('Falta algo por escribir');
  await page.locator('main:visible [data-lang-toggle]').click();
  await expect(row(page, 0)).toContainText('Something is missing');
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
    const line = await row(page, 4).evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(line).toBeLessThanOrEqual(0);
    expect((await field(page, 4).boundingBox())!.width).toBeGreaterThan(80);
    // Teclas enteras a la vista y del tamaño de un dedo.
    const keys = await page.locator('.graph-keys:visible button').evaluateAll((all) => all.map((el) => el.getBoundingClientRect()).map(({ width, height, bottom }) => [Math.min(width, height), bottom]));
    expect(Math.min(...keys.map(([side]) => side!))).toBeGreaterThanOrEqual(28);
    expect(Math.max(...keys.map(([, bottom]) => bottom!))).toBeLessThanOrEqual(height);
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
