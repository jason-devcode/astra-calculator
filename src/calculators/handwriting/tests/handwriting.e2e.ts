import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/#handwriting');
  await expect(page.locator('.ink-canvas canvas').first()).toBeVisible();
  await expect(page.locator('.ink')).toHaveAttribute('data-reader', 'image', { timeout: 20_000 }); // el modelo grande ya está cargado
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
/** Pulsa algo del panel «Más» o de las opciones del lápiz. */
async function more(page: Page, name: string): Promise<void> {
  await page.locator('[data-calculator=handwriting][data-mounted]').waitFor(); // recién recargada, aún no responde
  await page.getByRole('button', { name: 'Más', exact: true }).click();
  await page.locator('.ink-menu').getByRole('button', { name }).click();
}
async function pen(page: Page, name: string): Promise<void> {
  const option = page.getByRole('button', { name });
  await page.getByRole('button', { name: 'Lápiz', exact: true }).click();
  if (!await option.isVisible()) await page.getByRole('button', { name: 'Lápiz', exact: true }).click();
  await option.click();
}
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

/** Píxeles con tinta en la hoja, de 0 a 1. */
const inked = (page: Page) => page.locator('.ink-canvas canvas').first().evaluate((canvas: HTMLCanvasElement) => {
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
  let sum = 0;
  for (let i = 3; i < data.length; i += 4) sum += data[i]! / 255;
  return sum / (data.length / 4);
});

test('el grosor cambia el trazo y se recuerda', async ({ page }) => {
  await pen(page, 'Trazo fino');
  await write(page, seven(60, 90));
  await expect.poll(() => inked(page)).toBeGreaterThan(0);
  const thin = await inked(page);
  await more(page, 'Borrar todo');
  await pen(page, 'Trazo grueso');
  await write(page, seven(60, 90));
  await expect.poll(() => inked(page)).toBeGreaterThan(thin * 1.6);
  await expect(formula(page)).toHaveText('7');
  await page.reload();
  await expect(page.locator('[data-do="tool:9"]')).toHaveAttribute('aria-pressed', 'true');
});

test('la goma borra trazos enteros al pasar por encima, y se deshace y se rehace', async ({ page }) => {
  await write(page, seven(30, 90), ...plus(85, 94), seven(150, 90));
  await expect(formula(page)).toHaveText('7+7');
  await page.getByRole('button', { name: 'Goma' }).click();
  await write(page, [[140, 80], [165, 90], [200, 100]]);
  await expect(formula(page)).toHaveText('7+');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(formula(page)).toHaveText('7+7');
  await page.getByRole('button', { name: 'Rehacer' }).click();
  await expect(formula(page)).toHaveText('7+');
});

test('el trazo inteligente endereza al levantar el lápiz, y se puede apagar', async ({ page }) => {
  const wavy = Array.from({ length: 21 }, (_, i): [number, number] => [40 + i * 10, 150 + (i % 2) * 5]);
  const heights = () => page.evaluate(() => (JSON.parse(localStorage.getItem('astra.handwriting.page')!).strokes as number[][]).map((stroke) => { const ys = stroke.filter((_, i) => i % 2); return Math.max(...ys) - Math.min(...ys); }));
  await write(page, wavy);
  await expect.poll(heights).toEqual([0]);
  await pen(page, 'Trazo inteligente');
  await write(page, wavy.map(([x, y]) => [x, y + 60]));
  await expect.poll(async () => (await heights())[1]).toBeGreaterThan(1);
});

const zoom = (page: Page) => page.locator('.ink-percent');

test('se acerca y se aleja sin perder el sitio, y lo escrito de cerca queda donde se escribió', async ({ page }) => {
  await write(page, seven(60, 90));
  await expect(formula(page)).toHaveText('7');
  await zoom(page).click(); // los botones se despliegan
  await page.getByRole('button', { name: 'Acercar' }).click();
  await page.getByRole('button', { name: 'Acercar' }).click();
  await expect(zoom(page)).toHaveText('156 %');
  const box = (await page.locator('.ink-canvas').boundingBox())!;
  await page.mouse.move(box.x + 100, box.y + 100);
  await page.mouse.wheel(0, 600); // la rueda mueve el papel
  await write(page, seven(60, 90));
  const tops = await page.evaluate(() => new Promise<number[]>((resolve) => setTimeout(() => resolve((JSON.parse(localStorage.getItem('astra.handwriting.page')!).strokes as number[][]).map((stroke) => stroke[1]!)), 100)));
  expect(tops[1]! - tops[0]!).toBeGreaterThan(150);
  await page.getByRole('button', { name: 'Verlo todo' }).click();
  await page.waitForTimeout(400);
  await page.reload();
  await expect(zoom(page)).not.toHaveText('156 %'); // la vista se recuerda
});

test('solo hay un panel desplegado, y se recoge al elegir o al volver al papel', async ({ page }) => {
  const panels = page.locator('.ink-panel:visible'), size = async () => (await page.locator('.ink-canvas').boundingBox())!.height;
  const height = await size();
  await page.getByRole('button', { name: 'Lápiz', exact: true }).click();
  await expect(panels).toHaveCount(1);
  await page.getByRole('button', { name: 'Texto y figuras' }).click();
  await expect(page.getByRole('button', { name: 'Flecha' })).toBeVisible();
  await expect(panels).toHaveCount(1);
  expect(await size()).toBe(height); // va encima: el papel no se mueve
  await page.getByRole('button', { name: 'Flecha' }).click();
  await expect(panels).toHaveCount(0);
  await page.getByRole('button', { name: 'Lápiz', exact: true }).click(); // coge el lápiz, sin opciones
  await expect(panels).toHaveCount(0);
  await more(page, 'Papel');
  await write(page, seven(60, 300));
  await expect(panels).toHaveCount(0);
  await expect(formula(page)).toHaveText('7');
});

test('lo de abajo se recoge para dejar sitio al papel, y se recuerda', async ({ page }) => {
  await write(page, seven(60, 90));
  await expect(formula(page)).toHaveText('7');
  const height = async () => (await page.locator('.ink-canvas').boundingBox())!.height, before = await height();
  const fold = page.getByRole('button', { name: 'Fórmula y sus botones' });
  await fold.click();
  await expect(formula(page)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Copiar LaTeX' })).toBeHidden();
  expect(await height()).toBeGreaterThan(before + 100);
  await write(page, ...plus(115, 94)); // se sigue escribiendo y leyendo
  await page.reload();
  await expect(fold).toHaveAttribute('aria-pressed', 'false');
  await fold.click();
  await expect(formula(page)).toHaveText('7+');
});

test('a pantalla completa se sigue escribiendo, y al salir todo vuelve a su sitio', async ({ page }) => {
  await write(page, seven(60, 90));
  await expect(formula(page)).toHaveText('7');
  const top = () => page.evaluate(() => { // dónde se ve lo escrito, en la ventana
    const { y, zoom } = JSON.parse(localStorage.getItem('astra.handwriting.view') ?? '{}'), [stroke] = JSON.parse(localStorage.getItem('astra.handwriting.page')!).strokes;
    return document.querySelector('.ink-canvas')!.getBoundingClientRect().top + (stroke[1] - y) * zoom;
  });
  const before = (await page.locator('.ink-canvas').boundingBox())!, full = page.getByRole('button', { name: 'Pantalla completa' });
  await full.click();
  const { height } = page.viewportSize()!;
  await expect.poll(async () => (await page.locator('.ink-canvas').boundingBox())!.y).toBe(0);
  await expect.poll(async () => (await page.locator('.ink-canvas').boundingBox())!.height).toBeGreaterThanOrEqual(height);
  await expect(page.getByRole('heading', { name: 'Escritura' })).toBeHidden();
  await expect.poll(top).toBeCloseTo(before.y + 90, 0);
  await write(page, ...plus(115, before.y + 94));
  await page.getByRole('button', { name: 'Fórmula y sus botones' }).click(); // también se puede pedir aquí
  await expect(formula(page)).toHaveText('7+');
  await page.getByRole('button', { name: 'Goma' }).click(); // las herramientas siguen a mano
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Escritura' })).toBeVisible();
  await expect.poll(top).toBeCloseTo(before.y + 90, 0);
  await expect(formula(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copiar LaTeX' })).toBeVisible();
});

test('cada expresión tiene un botón con la vista previa de su LaTeX', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await write(page, seven(30, 60), ...plus(85, 64), seven(150, 60));
  await expect(formula(page)).toHaveText('7+7');
  await write(page, seven(60, 260));
  await expect(formula(page)).toHaveText('7');
  await page.getByRole('button', { name: 'Fórmula y sus botones' }).click(); // también con lo de abajo recogido
  const chips = page.getByRole('button', { name: 'Vista previa del LaTeX' }), card = page.getByRole('group', { name: 'LaTeX de esta expresión' });
  await expect(chips).toHaveCount(2);
  await chips.first().click();
  await expect(card.locator('code')).toHaveText('7+7');
  await expect(card.locator('.math')).toHaveText('7+7');
  const [paper, box] = [(await page.locator('.ink-page').boundingBox())!, (await card.boundingBox())!];
  expect([box.x >= paper.x, box.x + box.width <= paper.x + paper.width, box.y > paper.y + 108]).toEqual([true, true, true]); // cabe, y no tapa su expresión
  await card.getByRole('button', { name: 'Copiar' }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('7+7');
  await card.getByRole('button', { name: 'Pasar a LaTeX' }).click();
  await expect(card.getByRole('button', { name: 'Volver a mi letra' })).toBeVisible();
  await chips.first().click(); // otra vez, la quita
  await expect(card).toBeHidden();
  await chips.last().click();
  await expect(card.locator('code')).toHaveText('7');
  await chips.last().click();
  await expect(card).toBeHidden();
  await chips.last().click();
  await card.getByRole('button', { name: 'Corregir' }).click();
  await expect(card).toBeHidden();
  await page.getByRole('textbox', { name: 'LaTeX de la fórmula' }).fill('x^2');
  await chips.last().click();
  await expect(card.locator('code')).toHaveText('x^2');
  await write(page, seven(230, 260)); // al volver al papel, se quita
  await expect(card).toBeHidden();
});

test('al volver, todo está como se dejó, hasta un texto a medias', async ({ page }) => {
  await write(page, seven(60, 90));
  await zoom(page).click();
  await page.getByRole('button', { name: 'Acercar' }).click();
  await page.getByRole('button', { name: 'Texto y figuras' }).click();
  await page.getByRole('button', { name: 'Texto', exact: true }).click();
  await write(page, [[60, 260]]);
  await page.keyboard.type('sin acabar');
  await page.reload(); // sin cerrar el texto ni esperar
  await expect(zoom(page)).toHaveText('125 %');
  await expect(page.getByRole('button', { name: 'Acercar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Texto y figuras' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('astra.handwriting.page')!).figures[0].text)).toBe('sin acabar');
});

test('la sesión se exporta entera y se importa en otro sitio tal como estaba', async ({ page, browser }) => {
  await write(page, seven(60, 90));
  await expect(formula(page)).toHaveText('7');
  await more(page, 'Papel');
  await page.getByRole('button', { name: 'Líneas' }).click();
  await page.getByRole('button', { name: 'Cuaderno' }).click();
  await page.keyboard.press('Escape'); // recoge el panel
  await page.getByRole('button', { name: 'Fórmula y sus botones' }).click();
  const download = page.waitForEvent('download');
  await more(page, 'Exportar la sesión');
  const file = await (await download).path();
  const kept = () => Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.startsWith('astra.handwriting.')));
  const before = await page.evaluate(kept);

  const other = await (await browser.newContext()).newPage(); // sin nada guardado, y con otro tamaño
  await other.goto(page.url());
  await expect(other.locator('.ink')).toHaveAttribute('data-reader', 'image', { timeout: 20_000 });
  await write(other, ...plus(100, 200));
  await other.locator('.ink-open').setInputFiles(file);
  await expect(other.locator('.ink-status')).toHaveText(/^Sesión abierta/);
  await expect(other.locator('.ink-page')).toHaveAttribute('data-look', 'notebook');
  await expect(formula(other)).toBeHidden();
  await expect(other.locator('.ink-tag')).toHaveCount(1);
  const after = await other.evaluate(kept);
  for (const name of ['page', 'book', 'paper', 'folded', 'view']) expect([name, after[`astra.handwriting.${name}`]]).toEqual([name, before[`astra.handwriting.${name}`]]);
  await other.getByRole('button', { name: 'Deshacer' }).click(); // vuelve lo que había
  await expect.poll(() => other.evaluate(() => JSON.parse(localStorage.getItem('astra.handwriting.page')!).strokes.length)).toBe(2);
  await other.context().close();
});

test('dos fórmulas separadas se leen cada una por su lado', async ({ page }) => {
  await write(page, seven(30, 40), ...plus(85, 44), seven(150, 40));
  await expect(formula(page)).toHaveText('7+7');
  await write(page, seven(60, 240));
  await expect(formula(page)).toHaveText('7'); // la última es la que se ve
  await page.getByRole('button', { name: 'Mover y elegir' }).click();
  const box = (await page.locator('.ink-canvas').boundingBox())!;
  await page.mouse.click(box.x + 45, box.y + 42);
  await expect(formula(page)).toHaveText('7+7');
  await page.getByRole('button', { name: 'Escribir el LaTeX' }).click();
  await page.getByRole('textbox', { name: 'LaTeX de la fórmula' }).fill('14');
  await page.mouse.click(box.x + 75, box.y + 242);
  await expect(formula(page)).toHaveText('7'); // corregir una no toca la otra
  await page.mouse.click(box.x + 45, box.y + 42);
  await expect(formula(page)).toHaveText('14');
});

test('se rodea lo escrito y se arrastra a otro sitio, y se puede deshacer', async ({ page }) => {
  await write(page, seven(30, 60), seven(150, 60));
  await page.getByRole('button', { name: 'Seleccionar rodeando' }).click();
  await write(page, [[15, 45], [75, 45], [75, 125], [15, 125], [15, 50]]);
  const lefts = () => page.evaluate(() => (JSON.parse(localStorage.getItem('astra.handwriting.page')!).strokes as number[][]).map((stroke) => Math.min(...stroke.filter((_, i) => i % 2 === 0))));
  const [first, second] = await lefts();
  await expect(page.getByRole('group', { name: 'Lo seleccionado' })).toBeVisible();
  await write(page, [[45, 80], [100, 180], [105, 220]]); // desde dentro: arrastra
  await expect.poll(async () => (await lefts())[0]! - first!).toBeCloseTo(60, 0);
  expect((await lefts())[1]).toBe(second); // lo que quedó fuera no se mueve
  await page.getByRole('button', { name: 'Duplicar' }).click();
  await expect.poll(async () => (await lefts()).length).toBe(3);
  await page.getByRole('button', { name: 'Borrar', exact: true }).click();
  await expect.poll(async () => (await lefts()).length).toBe(2);
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect.poll(lefts).toEqual([first, second]);
});

test('en limpio, la fórmula ocupa el sitio de la letra, y se descarga como imagen', async ({ page }) => {
  await write(page, seven(30, 60), ...plus(85, 64), seven(150, 60));
  await expect(formula(page)).toHaveText('7+7');
  await expect.poll(() => inked(page)).toBeGreaterThan(0);
  const written = await inked(page);
  await more(page, 'Ver las fórmulas de imprenta');
  await expect.poll(async () => Math.abs(await inked(page) - written) / written).toBeGreaterThan(0.1);
  const download = page.waitForEvent('download');
  await more(page, 'Descargar como imagen');
  const file = await download, bytes = readFileSync(await file.path());
  expect(file.suggestedFilename()).toMatch(/\.png$/);
  // El ancho va en la cabecera del PNG: lo escrito mide unos 150, más los márgenes, a cuatro píxeles por unidad.
  expect([bytes.subarray(1, 4).toString(), bytes.readUInt32BE(16) > 700]).toEqual(['PNG', true]);
  await more(page, 'Ver las fórmulas de imprenta');
  await expect.poll(async () => Math.abs(await inked(page) - written) / written).toBeLessThan(0.02);
});

test('una fórmula pintada en el lienzo es igual que la compuesta con HTML', async ({ page }) => {
  const gap = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const [{ boxOf }, { draw, settle }, { printOf }, { tokensOf }] = await Promise.all([load('/src/calculators/handwriting/tex.ts'), load('/src/ui/math.ts'), load('/src/ui/math-print.ts'), load('/src/calculators/handwriting/typed.ts')]);
    const box = boxOf(tokensOf('\\sum_{k=0}^{n}\\frac{\\sqrt{x_k^2}}{\\hat{y}}\\left(\\frac{a}{b}\\right)'));
    const html = document.createElement('div');
    html.className = 'math math-display';
    html.style.cssText = 'position:absolute;left:0;top:0;font-size:100px';
    html.append(draw(box));
    document.body.append(html);
    settle(html);
    const from = html.getBoundingClientRect(), print = printOf(box);
    const letters = [...html.querySelectorAll<HTMLElement>('.math-text')].map((letter) => letter.getBoundingClientRect().left - from.left);
    const painted = print.marks.filter((mark: { kind: string }) => mark.kind === 'text').map((mark: { x: number }) => mark.x * 100);
    return { count: [letters.length, painted.length], worst: Math.max(...letters.map((left, i) => Math.abs(left - painted[i]))), signs: print.marks.filter((mark: { kind: string }) => mark.kind === 'shape').length, bars: print.marks.filter((mark: { kind: string }) => mark.kind === 'bar').length };
  });
  expect(gap.count[0]).toBe(gap.count[1]);
  expect(gap.worst).toBeLessThan(1); // de una letra de 100 píxeles
  expect([gap.signs, gap.bars]).toEqual([2, 3]); // sumatorio y raíz; dos fracciones y la raya de la raíz
});

test('lo rodeado se puede leer aparte aunque esté pegado', async ({ page }) => {
  await write(page, seven(30, 60), ...plus(85, 64), seven(150, 60));
  await expect(formula(page)).toHaveText('7+7');
  await page.getByRole('button', { name: 'Seleccionar rodeando' }).click();
  await write(page, [[142, 45], [195, 45], [195, 125], [142, 125], [142, 50]]);
  await page.getByRole('button', { name: 'Una expresión' }).click();
  await expect(formula(page)).toHaveText('7');
});

test('una expresión pasa a LaTeX en el papel, se corrige allí y vuelve a la letra', async ({ page }) => {
  await write(page, seven(30, 60), ...plus(85, 64), seven(150, 60));
  await expect(formula(page)).toHaveText('7+7');
  await expect.poll(() => inked(page)).toBeGreaterThan(0);
  const written = await inked(page), differs = async () => Math.abs(await inked(page) - written) / written;
  await page.getByRole('button', { name: 'Seleccionar rodeando' }).click();
  await write(page, [[60, 62]]); // un toque la selecciona entera
  await page.getByRole('button', { name: 'Pasar a LaTeX' }).click();
  await expect.poll(differs).toBeGreaterThan(0.1);
  // Lo que se escribe al lado es otra: no la cambia.
  await pen(page, 'Trazo medio');
  await write(page, seven(210, 60));
  await expect(formula(page)).toHaveText('7');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(formula(page)).toHaveText('7+7');
  await page.reload();
  await expect.poll(differs, { timeout: 20_000 }).toBeGreaterThan(0.1);
  await page.getByRole('button', { name: 'Ver esta expresión en LaTeX o en mi letra' }).click();
  await expect.poll(differs).toBeLessThan(0.02);
});

test('cada capa tiene lo suyo: se oculta, se nombra, se exporta y se importa', async ({ page }) => {
  await write(page, seven(60, 60));
  await expect(formula(page)).toHaveText('7');
  await expect.poll(() => inked(page)).toBeGreaterThan(0);
  const one = await inked(page);
  await more(page, 'Capas');
  await page.getByRole('button', { name: '+ Capa', exact: true }).click();
  const rows = page.locator('.ink-layer');
  await expect(rows).toHaveCount(2);
  await rows.first().getByRole('textbox', { name: 'Nombre' }).fill('Borrador');
  await page.getByRole('button', { name: 'Más', exact: true }).click(); // recoge el panel
  await write(page, ...plus(150, 64));
  await expect.poll(() => inked(page)).toBeGreaterThan(one * 1.3); // se ven las dos
  await more(page, 'Capas');
  await rows.last().getByRole('button', { name: 'Mostrar' }).click();
  const download = page.waitForEvent('download');
  await rows.first().getByRole('button', { name: 'Exportar esta' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('astra-Borrador.json');
  await rows.first().getByRole('button', { name: 'Quitar' }).click();
  await expect(rows).toHaveCount(1);
  await page.locator('.ink-open').setInputFiles(await file.path());
  await expect(rows).toHaveCount(2);
  await expect(rows.first().getByRole('textbox', { name: 'Nombre' })).toHaveValue('Borrador');
  await page.locator('.ink-open').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.locator('.ink-status')).toHaveText('Ese archivo no tiene capas de Escritura');
  await page.reload();
  await more(page, 'Capas');
  await expect(rows).toHaveCount(2);
  await rows.last().getByRole('button', { name: 'Mostrar' }).click();
  await rows.last().getByRole('button', { name: 'Escribir en esta capa' }).click();
  await expect(formula(page)).toHaveText('7');
});

test('texto y figuras acompañan a la fórmula sin que el lector los mire', async ({ page }) => {
  await write(page, seven(30, 60), ...plus(85, 64), seven(150, 60));
  await expect(formula(page)).toHaveText('7+7');
  const figures = () => page.evaluate(() => (JSON.parse(localStorage.getItem('astra.handwriting.page')!).figures ?? []) as { kind: string; text?: string; x: number }[]);
  await page.getByRole('button', { name: 'Texto y figuras' }).click();
  await page.getByRole('button', { name: 'Caja' }).click();
  await write(page, [[15, 40], [120, 90], [205, 125]]); // alrededor de la fórmula
  await page.getByRole('button', { name: 'Texto y figuras' }).click();
  await page.getByRole('button', { name: 'Flecha' }).click();
  await write(page, [[60, 200], [100, 160], [110, 130]]);
  await page.getByRole('button', { name: 'Texto y figuras' }).click();
  await page.getByRole('button', { name: 'Texto', exact: true }).click();
  await write(page, [[40, 220]]);
  await page.keyboard.type('sale catorce');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await figures()).map(({ kind, text }) => text ?? kind)).toEqual(['box', 'arrow', 'sale catorce']);
  await page.waitForTimeout(400);
  await expect(formula(page)).toHaveText('7+7');
  // Se vuelve a abrir tocándolo, y se cambia.
  await write(page, [[60, 222]]);
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await figures())[2]!.text).toBe('sale catorce!');
  // Se selecciona y se arrastra como lo demás; sin trazos no se ofrece LaTeX.
  await page.getByRole('button', { name: 'Seleccionar rodeando' }).click();
  await write(page, [[60, 222]]);
  await expect(page.getByRole('button', { name: 'Duplicar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pasar a LaTeX' })).toBeHidden();
  const { x } = (await figures())[2]!;
  await write(page, [[60, 222], [90, 222], [100, 222]]);
  await expect.poll(async () => (await figures())[2]!.x - x).toBeCloseTo(40, 0);
  await page.getByRole('button', { name: 'Goma' }).click();
  await write(page, [[10, 80], [20, 82]]);
  await expect.poll(async () => (await figures()).map(({ kind }) => kind)).toEqual(['arrow', 'text']);
  await expect(formula(page)).toHaveText('7+7');
});

// Con toques de verdad, no eventos simulados: así llegan en un teléfono.
for (const [name, tool, wait, before] of [['a la vez', 'pen', 0, 0], ['con el segundo dedo tarde y el primero ya en marcha', 'pen', 350, 24], ['después de un trazo largo, que se queda', 'pen', 600, 90], ['con la mano', 'tool:hand', 350, 0], ['con la goma', 'tool:eraser', 350, 10], ['con figuras', 'tool:box', 350, 24]] as const) {
  test(`pellizcar amplía y mueve el papel ${name}`, async ({ page }) => {
    if (tool === 'tool:box') await page.getByRole('button', { name: 'Texto y figuras' }).click();
    if (tool !== 'pen') await page.locator(`[data-calculator=handwriting] [data-do="${tool}"]`).click();
    const box = (await page.locator('.ink-canvas').boundingBox())!, client = await page.context().newCDPSession(page);
    const fingers = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: [number, number][]) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x: box.x + x, y: box.y + y, id })) });
    let x = 100;
    await fingers('touchStart', [x, 200]);
    for (; x < 100 + before; x += 3) await fingers('touchMove', [x, 200]);
    await page.waitForTimeout(wait);
    await fingers('touchStart', [x, 200], [x + 50, 200]);
    for (let i = 1; i <= 10; i++) await fingers('touchMove', [x, 200 + i * 4], [x + 50 + i * 5, 200 + i * 4]);
    await fingers('touchEnd');
    await expect(zoom(page)).toHaveText('200 %');
    // El punto bajo el primer dedo sigue bajo él: se ha ampliado y también movido.
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('astra.handwriting.view') ?? 'null')?.y as number)).toBeCloseTo(200 - 240 / 2, 0);
    const kept = await page.evaluate(() => { const { strokes = [], figures = [] } = JSON.parse(localStorage.getItem('astra.handwriting.page') ?? '{}'); return strokes.length + figures.length; });
    expect(kept).toBe(before > 80 ? 1 : 0);
    // Y después, con un dedo, se escribe otra vez.
    if (tool !== 'pen') return;
    await fingers('touchStart', [60, 300]);
    for (let i = 1; i <= 8; i++) await fingers('touchMove', [60 + i * 10, 300]);
    await fingers('touchEnd');
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('astra.handwriting.page') ?? '{"strokes":[]}').strokes.length)).toBe(kept + 1);
  });
}

test('con el teclado abierto se ve lo que se escribe, abajo y en el papel', async ({ page }) => {
  const width = 392, tall = 860, keyboard = 325, box = (selector: string) => page.locator(selector).boundingBox();
  await page.setViewportSize({ width, height: tall });
  await write(page, seven(60, 90));
  await expect(formula(page)).toHaveText('7');
  for (const full of [false, true]) {
    if (full) { await page.getByRole('button', { name: 'Pantalla completa' }).click(); await page.getByRole('button', { name: 'Fórmula y sus botones' }).click(); }
    await page.getByRole('button', { name: 'Escribir el LaTeX' }).click();
    await page.setViewportSize({ width, height: tall - keyboard }); // lo que hace Android al abrirlo
    const field = (await box('.ink-latex'))!, paper = (await box('.ink-canvas'))!;
    expect([field.y >= 0, field.y + field.height <= tall - keyboard, paper.height > 100]).toEqual([true, true, true]);
    await page.getByRole('button', { name: 'Escribir el LaTeX' }).click();
    await page.setViewportSize({ width, height: tall });
  }
  await page.getByRole('button', { name: 'Texto y figuras' }).click();
  await page.getByRole('button', { name: 'Texto', exact: true }).click();
  const paper = (await box('.ink-canvas'))!;
  await write(page, [[60, paper.height - 80]]);
  await page.setViewportSize({ width, height: tall - keyboard });
  await expect.poll(async () => { const text = (await box('.ink-text'))!, now = (await box('.ink-canvas'))!; return text.y >= now.y && text.y + text.height <= now.y + now.height; }).toBe(true);
  await page.keyboard.type('se ve');
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('astra.handwriting.page')!).figures[0].text)).toBe('se ve');
});

for (const [name, tool, clean] of [['por su asa', 'pen', false], ['manteniéndola pulsada, con el lápiz', 'pen', false], ['manteniéndola pulsada, con la mano y ya en LaTeX', 'tool:hand', true]] as const) {
  test(`una expresión se mueve ${name}, y se deshace`, async ({ page }) => {
    await write(page, seven(60, 60), ...plus(115, 64));
    await write(page, seven(60, 300));
    await expect(page.locator('.ink-tag')).toHaveCount(2);
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('astra.handwriting.page')!) as { strokes: number[][]; words?: { printed?: true }[] });
    const chip = page.getByRole('button', { name: 'Vista previa del LaTeX' }).first();
    if (clean) {
      await chip.click();
      await page.getByRole('group', { name: 'LaTeX de esta expresión' }).getByRole('button', { name: 'Pasar a LaTeX' }).click();
      await page.keyboard.press('Escape');
    }
    if (tool !== 'pen') await page.locator(`[data-calculator=handwriting] [data-do="${tool}"]`).click();
    const { strokes } = await saved(), box = (await page.locator('.ink-canvas').boundingBox())!, client = await page.context().newCDPSession(page);
    const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + x, y: box.y + y, id: 0 }] });
    let [x, y] = [80, 80];
    if (name === 'por su asa') {
      const grip = (await page.getByRole('button', { name: 'Arrastra para mover' }).first().boundingBox())!;
      [x, y] = [grip.x - box.x + grip.width / 2, grip.y - box.y + grip.height / 2];
    }
    await finger('touchStart', x, y);
    if (name !== 'por su asa') await page.waitForTimeout(600);
    const tag = page.locator('.ink-tag').first(), from = (await tag.boundingBox())!;
    for (let i = 1; i <= 10; i++) await finger('touchMove', x + i * 6, y + i * 10);
    await expect.poll(async () => { const to = (await tag.boundingBox())!; return [Math.round(to.x - from.x), Math.round(to.y - from.y)]; }).toEqual([60, 100]); // sigue al dedo
    await finger('touchEnd');
    await expect.poll(async () => (await saved()).strokes.map((stroke, i) => [0, 1].map((k) => Math.round(stroke[k]! - strokes[i]![k]!)))).toEqual([[60, 100], [60, 100], [60, 100], [0, 0]]);
    await expect(page.locator('.ink-tag')).toHaveCount(2);
    await chip.click();
    await expect(page.locator('.ink-peek code')).toHaveText('7+');
    expect((await saved()).words?.some(({ printed }) => printed) ?? false).toBe(clean); // en LaTeX sigue en LaTeX
    await page.getByRole('button', { name: 'Deshacer' }).click();
    await expect.poll(async () => (await saved()).strokes).toEqual(strokes);
  });
}

test('la vista previa se cierra con su aspa o tocando el papel, también con la mano', async ({ page }) => {
  await write(page, seven(60, 60));
  const chip = page.getByRole('button', { name: 'Vista previa del LaTeX' }), card = page.locator('.ink-peek'), box = (await page.locator('.ink-canvas').boundingBox())!;
  for (const tool of ['pen', 'tool:hand']) {
    if (tool !== 'pen') await page.locator(`[data-calculator=handwriting] [data-do="${tool}"]`).click();
    await chip.click();
    await page.getByRole('button', { name: 'Cerrar la vista previa' }).click();
    await expect(card).toBeHidden();
    await chip.click();
    await expect(card).toBeVisible();
    await page.mouse.click(box.x + 330, box.y + 40);
    await expect(card).toBeHidden();
  }
  await more(page, 'Papel');
  await page.mouse.click(box.x + 200, box.y + box.height - 70); // lo desplegado, igual
  await expect(page.locator('.ink-panel:visible')).toHaveCount(0);
});

test('escribir encima de una expresión sin pararse no la levanta', async ({ page }) => {
  await write(page, seven(60, 60), ...plus(115, 64));
  await expect(formula(page)).toHaveText('7+');
  await write(page, [[70, 90], [110, 90], [150, 92]]);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('astra.handwriting.page')!).strokes.length)).toBe(4);
});

const page0 = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('astra.handwriting.page')!) as { strokes: number[][]; nibs: number[][]; figures?: { kind: string; x: number; y: number; width: number; height: number; size: number; points?: number[] }[] });

test('lo seleccionado se agranda por una esquina: una expresión con su forma, una caja a su aire', async ({ page }) => {
  await write(page, seven(60, 60), ...plus(115, 64));
  await expect(formula(page)).toHaveText('7+');
  const before = await page0(page), wide = (strokes: number[][]) => { const xs = strokes.flat().filter((_, i) => i % 2 === 0); return Math.max(...xs) - Math.min(...xs); };
  const xs = before.strokes.flatMap((s) => s.filter((_, i) => i % 2 === 0)), ys = before.strokes.flatMap((s) => s.filter((_, i) => i % 2)), [right, bottom, left, top] = [Math.max(...xs), Math.max(...ys), Math.min(...xs), Math.min(...ys)];
  await page.getByRole('button', { name: 'Seleccionar rodeando' }).click();
  await write(page, [[75, 60]]);
  await expect(page.getByRole('button', { name: 'Duplicar' })).toBeVisible();
  await write(page, [[right + 12, bottom + 12], [right + 60, bottom + 40], [right + 12 + (right - left), bottom + 12 + (bottom - top)]]);
  await expect.poll(async () => wide((await page0(page)).strokes) / wide(before.strokes)).toBeCloseTo(2, 1);
  const after = await page0(page);
  expect([after.strokes[0]![0], after.strokes[0]![1]].map((value, i) => Math.abs(value! - before.strokes[0]![i]!) < 6)).toEqual([true, true]); // la esquina contraria no se mueve
  expect(after.nibs[0]![0]! / before.nibs[0]![0]!).toBeCloseTo(2, 1);
  await expect(formula(page)).toHaveText('7+'); // se lee igual
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect.poll(async () => (await page0(page)).strokes).toEqual(before.strokes);

  await page.getByRole('button', { name: 'Texto y figuras' }).click();
  await page.getByRole('button', { name: 'Caja' }).click();
  await write(page, [[60, 200], [100, 230], [160, 250]]);
  await page.getByRole('button', { name: 'Seleccionar rodeando' }).click();
  await write(page, [[60, 225]]);
  await write(page, [[172, 262], [200, 262], [222, 262]]);
  await expect.poll(async () => { const box = (await page0(page)).figures![0]!; return [Math.round(box.width), Math.round(box.height), Math.round(box.size * 10)]; }).toEqual([150, 50, 35]);

  await page.getByRole('button', { name: 'Texto y figuras' }).click();
  await page.getByRole('button', { name: 'Flecha' }).click();
  await write(page, [[60, 300], [100, 300], [160, 300]]);
  await page.getByRole('button', { name: 'Seleccionar rodeando' }).click();
  await write(page, [[110, 300]]);
  await write(page, [[160, 300], [180, 320], [200, 330]]); // de una flecha se mueve la punta
  await expect.poll(async () => { const arrow = (await page0(page)).figures![1]!; return [arrow.x, arrow.y, arrow.width, arrow.height].map(Math.round); }).toEqual([60, 300, 140, 30]);
});

for (const printed of [false, true]) test(`ajustar un trazo suelto cambia lo que se lee${printed ? ', también en LaTeX' : ''}`, async ({ page }) => {
  await write(page, ...plus(120, 100)); // un más cuya raya vertical, apartada, deja de cruzar
  await expect(formula(page)).toHaveText('+');
  await write(page, seven(60, 96), seven(185, 96));
  await expect(formula(page)).toHaveText('7+7');
  if (printed) await page.getByRole('button', { name: 'Ver esta expresión en LaTeX' }).click();
  await page.getByRole('button', { name: 'Seleccionar rodeando' }).click();
  await write(page, [[75, 96]]);
  await page.getByRole('button', { name: 'Ajustar trazos' }).click();
  const before = await page0(page);
  await write(page, [[140, 104], [140, 60], [140, 20], [140, 4]]); // la raya vertical, muy arriba
  await expect.poll(async () => { const { strokes } = await page0(page); return strokes.map((stroke, i) => Math.round(stroke[1]! - before.strokes[i]![1]!)); }).toEqual([0, -100, 0, 0]);
  await expect(formula(page)).not.toHaveText('7+7'); // se ha vuelto a leer
  await expect(page.locator('.ink-picked code')).toHaveText(/7/);
  await expect(page.locator('.ink-tag')).toBeHidden(); // seleccionando no estorba
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(formula(page)).toHaveText('7+7');
  // Y un trazo se estira por su esquina sin cambiar de grosor.
  await write(page, [[122, 120]]);
  await write(page, [[172, 132], [185, 132], [202, 132]]);
  await expect.poll(async () => { const { strokes, nibs } = await page0(page), [bar] = strokes; return [Math.round(Math.abs(bar!.at(-2)! - bar![0]!) / 10), nibs[0]![0]]; }).toEqual([7, before.nibs[0]![0]]);
  await page.getByRole('button', { name: 'Hecho' }).click();
  await expect(page.getByRole('button', { name: 'Ajustar trazos' })).toBeVisible();
});

test('en modo dibujo lo trazado no se lee, y se vuelve a escribir cuando se quiera', async ({ page }) => {
  await write(page, seven(60, 60), ...plus(115, 64));
  await expect(formula(page)).toHaveText('7+');
  const mode = page.getByRole('button', { name: 'Modo dibujo' });
  await mode.click();
  await expect(page.locator('.ink-status')).toHaveText(/no se lee/);
  await write(page, seven(180, 60), [[60, 250], [90, 200], [120, 250], [150, 200]]); // al lado de la fórmula, y lejos
  await expect.poll(async () => (await page0(page)).figures?.map(({ kind }) => kind)).toEqual(['free', 'free']);
  await page.waitForTimeout(300);
  await expect(formula(page)).toHaveText('7+');
  expect((await page0(page)).strokes).toHaveLength(3);
  await page.reload(); // se recuerda
  await expect(mode).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Goma' }).click(); // la goma sirve para las dos cosas
  await write(page, [[85, 225], [100, 228], [125, 225]]);
  await expect.poll(async () => (await page0(page)).figures?.length).toBe(1);
  await mode.click();
  await expect(mode).toHaveAttribute('aria-pressed', 'false');
  await write(page, seven(60, 330));
  await expect(formula(page)).toHaveText('7');
});

test('todo el lienzo se exporta a un PDF de una página, también lo que no cabe en la pantalla', async ({ page }) => {
  await write(page, seven(60, 60));
  await shape(page, 'Caja', [100, 200], [150, 240], [200, 260]);
  await page.locator('.ink-canvas').hover();
  await page.mouse.wheel(0, 2000);
  await page.getByRole('button', { name: 'Lápiz', exact: true }).click();
  await write(page, seven(60, 200));
  const download = page.waitForEvent('download');
  await more(page, 'Descargar todo el lienzo en PDF');
  const file = await download, text = readFileSync(await file.path()).toString('latin1');
  expect(file.suggestedFilename()).toMatch(/^astra-[\d-]+\.pdf$/);
  await expect(page.locator('.ink-status')).toHaveText('PDF guardado');
  const { strokes } = await page0(page), ys = strokes.flatMap((stroke) => stroke.filter((_, i) => i % 2)), [, width, height] = /MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(text)!.map(Number);
  expect(height! / 0.75 - 48).toBeCloseTo(Math.max(...ys) - Math.min(...ys), 0); // de la primera a la última, con su margen
  expect(width! / 0.75).toBeGreaterThan(140);
});

/** Coge una figura del panel y la arrastra. */
async function shape(page: Page, name: string, ...stroke: [number, number][]): Promise<void> {
  await page.getByRole('button', { name: 'Texto y figuras' }).click();
  await page.locator('.ink-shapes').getByRole('button', { name, exact: true }).click();
  await write(page, stroke);
}
test('un ángulo lleva una letra griega o sus grados, y se abre por sus puntas', async ({ page }) => {
  await shape(page, 'Ángulo', [100, 200], [130, 170], [170, 130]);
  const angle = async () => (await page0(page)).figures![0] as unknown as { marks: string; letters: string[]; points: number[] };
  expect(await angle()).toMatchObject({ marks: 'letters', letters: ['θ'] });
  await page.getByRole('button', { name: 'φ' }).click(); // ya está seleccionado, con sus opciones
  await expect.poll(async () => (await angle()).letters).toEqual(['φ']);
  await page.getByRole('textbox', { name: 'Letra' }).fill('A');
  await page.getByRole('button', { name: 'Grados' }).click();
  await expect.poll(angle).toMatchObject({ marks: 'degrees', letters: ['A'] });
  await write(page, [[170, 130], [140, 110], [102, 100]]); // casi recto: lo es
  await expect.poll(async () => { const [vx, , , , bx] = (await angle()).points; return Math.abs(bx! - vx!); }).toBeLessThan(0.1);
});

test('en un plano se ponen divisiones, nombres y vectores que van con él', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 900 });
  await page.getByRole('button', { name: 'Fórmula y sus botones' }).click();
  await shape(page, 'Plano cartesiano', [60, 40], [150, 150], [260, 240]);
  const figures = async () => (await page0(page)).figures as unknown as Record<string, unknown>[];
  await page.getByRole('textbox', { name: 'Divisiones →' }).fill('4');
  await page.getByRole('textbox', { name: 'Divisiones ↑' }).fill('4');
  await page.getByRole('textbox', { name: 'Eje →' }).fill('t');
  await page.getByRole('button', { name: 'Números' }).click();
  await expect.poll(async () => (await figures())[0]).toMatchObject({ across: 4, up: 4, names: ['t', 'y'], numbers: true, grid: true });
  await page.getByRole('button', { name: '+ Vector' }).click();
  await page.getByRole('textbox', { name: 'Nombre del vector' }).fill('AB');
  await page.getByRole('textbox', { name: 'Desde x' }).fill('-2');
  await page.getByRole('textbox', { name: 'Hasta y' }).fill('1');
  await page.getByRole('button', { name: 'Componentes' }).click();
  // Origen en (160, 140) y 25 por división: de (-2, 0) a (2, 1).
  await expect.poll(async () => (await figures())[1]).toMatchObject({ kind: 'vector', name: 'AB', parts: true, x: 110, y: 140, width: 100, height: -25 });
  await write(page, [[210, 115], [200, 100], [186, 91]]); // la punta, cerca de (1, 2)
  await expect(page.getByRole('textbox', { name: 'Hasta x' })).toHaveValue('1');
  await expect(page.getByRole('textbox', { name: 'Hasta y' })).toHaveValue('2');
  // Se dibuja otro con el dedo, y también se ajusta.
  await shape(page, 'Vector', [161, 142], [180, 150], [209, 164]);
  await expect.poll(async () => (await figures())[2]).toMatchObject({ x: 160, y: 140, width: 50, height: 25 });
  const before = await figures();
  await page.getByRole('button', { name: 'Seleccionar rodeando' }).click();
  await write(page, [[160, 60]]); // el eje
  await write(page, [[160, 60], [180, 60], [200, 70]]);
  await expect.poll(async () => (await figures()).map(({ x, y }, i) => [Math.round((x as number) - (before[i]!['x'] as number)), Math.round((y as number) - (before[i]!['y'] as number))])).toEqual([[40, 10], [40, 10], [40, 10]]);
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect.poll(figures).toEqual(before);
  await expect(formula(page)).toHaveText(''); // nada de esto se lee
});

test('un toque basta para seleccionar: el plano, su vector, y vuelta a lo que se hacía', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 900 });
  await page.getByRole('button', { name: 'Fórmula y sus botones' }).click();
  await shape(page, 'Plano cartesiano', [60, 40], [150, 150], [260, 240]); // centro en (160, 140), a 20 por división
  await page.getByRole('button', { name: '+ Vector' }).click(); // de (0, 0) a (2, 3): hasta (200, 80)
  const figures = async () => (await page0(page)).figures!.map(({ kind, x, y, width, height }) => [kind, ...[x, y, width, height].map(Math.round)]);
  const plane = page.getByRole('textbox', { name: 'Eje →' }), vector = page.getByRole('textbox', { name: 'Nombre del vector' }), pen = page.getByRole('button', { name: 'Lápiz', exact: true });
  await write(page, [[330, 400]]); // fuera: se vuelve al lápiz
  await expect(pen).toHaveAttribute('aria-pressed', 'true');

  await write(page, [[60 + 12, 140]]); // con el lápiz, en el eje
  await expect(plane).toBeVisible();
  await write(page, [[180, 110]]); // y en su vector, con el plano seleccionado
  await expect(vector).toBeVisible();
  await write(page, [[200, 80], [210, 90], [220, 100]]); // se tira de su punta
  await expect.poll(figures).toEqual([['plane', 60, 40, 200, 200], ['vector', 160, 140, 60, -40]]);
  await write(page, [[240, 220]]); // dentro del plano, donde no hay nada: el plano
  await expect(plane).toBeVisible();
  await write(page, [[190, 120], [180, 130], [170, 140]]); // se coge el vector sin tocarlo antes: se mueve él, no el plano
  await expect.poll(figures).toEqual([['plane', 60, 40, 200, 200], ['vector', 140, 160, 60, -40]]);

  await page.getByRole('button', { name: 'Mover y elegir' }).click();
  await write(page, [[240, 220]]); // con la mano, en cualquier parte del plano
  await expect(plane).toBeVisible();
  await write(page, [[330, 400]]);
  await expect(page.getByRole('button', { name: 'Mover y elegir' })).toHaveAttribute('aria-pressed', 'true');
  expect((await page0(page)).figures).toHaveLength(2); // ningún toque ha dejado un punto
  expect((await page0(page)).strokes).toHaveLength(0);
});

for (const mode of ['fórmulas', 'dibujo']) test(`una figura se levanta manteniéndola pulsada, en modo ${mode}`, async ({ page }) => {
  if (mode === 'dibujo') await page.getByRole('button', { name: 'Modo dibujo' }).click();
  await shape(page, 'Caja', [60, 60], [120, 100], [180, 140]);
  await page.locator('[data-calculator=handwriting] [data-do=pen]').click();
  const box = (await page.locator('.ink-canvas').boundingBox())!, client = await page.context().newCDPSession(page);
  const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + x, y: box.y + y, id: 0 }] });
  await finger('touchStart', 60, 100);
  await page.waitForTimeout(600);
  for (let i = 1; i <= 8; i++) await finger('touchMove', 60 + i * 5, 100 + i * 10);
  await finger('touchEnd');
  await expect.poll(async () => { const { strokes, figures } = await page0(page); return [strokes.length, ...figures!.map(({ x, y }) => [Math.round(x), Math.round(y)])]; }).toEqual([0, [100, 140]]);
  await expect(page.getByRole('button', { name: 'Duplicar' })).toBeVisible(); // queda seleccionada
});

test('al volver a abrir, lo leído está ya en LaTeX aunque el lector no cargue, y solo se relee lo que cambia', async ({ page }) => {
  await write(page, seven(60, 60), ...plus(115, 64));
  await write(page, seven(60, 300));
  await expect(page.locator('.ink-tag')).toHaveCount(2);
  await page.getByRole('button', { name: 'Vista previa del LaTeX' }).first().click();
  const written = await inked(page);
  await page.locator('.ink-peek').getByRole('button', { name: 'Pasar a LaTeX' }).click();
  await page.keyboard.press('Escape');
  await expect(formula(page)).toHaveText('7+');
  await expect.poll(async () => Math.abs(await inked(page) - written) / written).toBeGreaterThan(0.05); // ya se ha pintado en LaTeX
  const letters = await inked(page);
  await page.route(/\.onnx$/, (route) => route.abort()); // sin modelo, nada se puede leer de nuevo
  await page.route(/symbols\.bin$/, (route) => route.abort());
  await page.reload();
  await expect(page.locator('.ink-tag')).toHaveCount(2);
  await page.getByRole('button', { name: 'Vista previa del LaTeX' }).first().click();
  await expect(page.locator('.ink-peek code')).toHaveText('7+');
  await page.keyboard.press('Escape');
  await expect.poll(async () => Math.abs(await inked(page) - letters) / letters).toBeLessThan(0.02); // igual que se dejó: en LaTeX
  await write(page, [[70, 330], [100, 330], [130, 332]]); // cambia la de abajo: la suya ya no vale; la otra, sí
  await expect(page.locator('.ink-tag')).toHaveCount(1);
});

test('en papel rayado lo escrito se apoya en la línea al parar', async ({ page }) => {
  await more(page, 'Papel');
  await page.getByRole('button', { name: 'Líneas' }).click();
  await page.getByRole('button', { name: 'Cuaderno' }).click();
  await expect(page.locator('.ink-page')).toHaveCSS('background-color', 'rgb(253, 250, 240)');
  await page.getByRole('button', { name: 'Más', exact: true }).click();
  await write(page, seven(60, 40));
  // Las líneas van de 48 en 48.
  const off = () => page.evaluate(() => { const [stroke] = JSON.parse(localStorage.getItem('astra.handwriting.page')!).strokes as number[][]; const bottom = Math.max(...stroke!.filter((_, i) => i % 2)); return Math.abs(bottom - Math.round(bottom / 48) * 48); });
  await expect.poll(off, { timeout: 4000 }).toBeLessThan(0.1);
  await expect(formula(page)).toHaveText('7');
  await page.reload();
  await expect(page.locator('.ink-page')).toHaveAttribute('data-look', 'notebook');
});

test('con dos dedos se amplía y no se escribe; con uno, la tinta puede salir por encima', async ({ page }) => {
  const box = (await page.locator('.ink-canvas').boundingBox())!;
  const touch = (type: string, id: number, x: number, y: number) => page.locator('.ink-canvas').dispatchEvent(type, { pointerId: id, pointerType: 'touch', clientX: box.x + x, clientY: box.y + y, button: type === 'pointermove' ? -1 : 0, bubbles: true, cancelable: true });
  await page.evaluate(() => { Element.prototype.setPointerCapture = () => undefined; });
  await touch('pointerdown', 1, 100, 200);
  await touch('pointerdown', 2, 200, 200);
  await touch('pointermove', 2, 300, 200);
  await touch('pointerup', 1, 100, 200);
  await touch('pointerup', 2, 300, 200);
  await expect(zoom(page)).toHaveText('200 %');
  await expect(page.getByText('Escribe una fórmula aquí')).toBeVisible();
  await zoom(page).click();
  await page.getByRole('button', { name: 'Tamaño natural' }).click();
  await pen(page, 'Tinta arriba');
  await touch('pointerdown', 3, 100, 200);
  for (let i = 1; i <= 8; i++) await touch('pointermove', 3, 100 + i * 10, 200);
  await touch('pointerup', 3, 180, 200);
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('astra.handwriting.page') ?? '{"strokes":[]}').strokes[0] as number[] | undefined);
  await expect.poll(stored).toBeTruthy();
  await page.waitForTimeout(500); // la vista se guarda al parar
  const view = await page.evaluate(() => JSON.parse(localStorage.getItem('astra.handwriting.view') ?? '{"y":0}').y as number);
  expect((await stored())![1]! - view).toBeCloseTo(200 - 56, 0);
});

/** Un PNG de papel con sombra y un 7 + 7 a boli, o vacío. */
const paper = async (page: Page, written = true): Promise<Buffer> => Buffer.from(await page.evaluate((ink) => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 2400, height: 1600 }), pen = canvas.getContext('2d')!;
  const light = pen.createLinearGradient(0, 0, 2400, 1600);
  light.addColorStop(0, '#f4f1e8');
  light.addColorStop(1, '#8d8a84');
  pen.fillStyle = light;
  pen.fillRect(0, 0, 2400, 1600);
  Object.assign(pen, { strokeStyle: '#26315f', lineWidth: 14, lineCap: 'round', lineJoin: 'round' });
  if (ink) pen.stroke(new Path2D('M500 500h300l-190 480M1000 740h300M1150 590v300M1500 500h300l-190 480'));
  return canvas.toDataURL('image/png').split(',')[1]!;
}, written), 'base64');

async function load(page: Page, button: string, buffer: Buffer): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button }).click();
  await (await chooser).setFiles({ name: 'foto.png', mimeType: 'image/png', buffer });
}

test('una foto pasa a la hoja, se lee y se puede completar a mano', async ({ page }) => {
  await load(page, 'Cargar foto', await paper(page));
  await page.getByRole('button', { name: 'Leer entera' }).click();
  await expect(formula(page)).toHaveText('7+7', { timeout: 15_000 });
  await expect(page.locator('.ink-status')).toHaveText('');
  await expect(page.getByRole('button', { name: 'Cargar foto' })).toBeHidden();
  await page.reload();
  await expect(formula(page)).toHaveText('7+7', { timeout: 20_000 });
  await more(page, 'Borrar todo');
  await expect(page.getByRole('button', { name: 'Cargar foto' })).toBeVisible();
});

test('de una captura oscura y con brillo se lee lo rodeado, como una sola fórmula', async ({ page }) => {
  const dark = Buffer.from(await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1080, height: 2000 }), pen = canvas.getContext('2d')!;
    pen.fillStyle = '#020203';
    pen.fillRect(0, 0, 1080, 2000);
    Object.assign(pen, { strokeStyle: '#58a8ff', shadowColor: '#2b6fff', shadowBlur: 10, lineWidth: 4, lineCap: 'round', lineJoin: 'round' });
    // 7 = 7. Medido en una captura de verdad: rayas de 3 o 4 píxeles, a 14 una de otra, y entre ellas un brillo de 10 a 20 sobre 255.
    pen.stroke(new Path2D('M400 300h50l-32 80M500 334h56M500 348h56M610 300h50l-32 80'));
    return canvas.toDataURL('image/png').split(',')[1]!;
  }), 'base64');
  await load(page, 'Cargar foto', dark);
  await expect(page.locator('.ink-shot')).toBeVisible();
  const shown = page.locator('.ink-shot'), box = (await shown.boundingBox())!, scale = Math.min(box.width / 1080, box.height / 2000), left = box.x + (box.width - 1080 * scale) / 2, top = box.y + (box.height - 2000 * scale) / 2;
  const at = (x: number, y: number) => [left + x * scale, top + y * scale] as const;
  await page.mouse.move(...at(60, 220));
  await page.mouse.down();
  for (const [x, y] of [[1020, 220], [1020, 460], [60, 460], [60, 230]] as const) await page.mouse.move(...at(x, y), { steps: 8 });
  await page.mouse.up();
  await expect(formula(page)).toHaveText('7=7', { timeout: 15_000 });
  await expect(page.locator('.ink-tag')).toHaveCount(1);
  // En LaTeX ocupa más o menos lo mismo, aunque cada letra venga en trozos.
  const wide = () => page.locator('.ink-canvas canvas').first().evaluate((canvas: HTMLCanvasElement) => {
    const { data, width, height } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height), inked = Array.from({ length: width }, (_, x) => x).filter((x) => { for (let y = 0; y < height; y += 2) if (data[(y * width + x) * 4 + 3]! > 128) return true; return false; });
    return inked.at(-1)! - inked[0]!;
  });
  const before = await wide();
  await page.getByRole('button', { name: 'Ver esta expresión en LaTeX' }).click();
  await expect.poll(async () => (await wide()) / before).toBeLessThan(0.99);
  expect((await wide()) / before).toBeGreaterThan(0.4);
});

test('de una foto con varias cosas se lee lo que se rodea, y luego otra', async ({ page }) => {
  await load(page, 'Cargar foto', await paper(page));
  const shot = page.locator('.ink-shot');
  await expect(shot).toBeVisible();
  const box = (await shot.boundingBox())!, scale = Math.min(box.width / 2400, box.height / 1600);
  const at = (x: number, y: number): [number, number] => [box.x + (box.width - 2400 * scale) / 2 + x * scale, box.y + (box.height - 1600 * scale) / 2 + y * scale];
  const circle = async (left: number, right: number): Promise<void> => {
    await page.mouse.move(...at(left, 350));
    await page.mouse.down();
    for (const [x, y] of [[right, 350], [right, 1100], [left, 1100], [left, 360]] as const) await page.mouse.move(...at(x, y), { steps: 5 });
    await page.mouse.up();
  };
  await circle(400, 900);
  await expect(formula(page)).toHaveText('7', { timeout: 15_000 });
  await more(page, 'Borrar todo');
  await page.getByRole('button', { name: 'Misma foto' }).click();
  await circle(400, 1400);
  await expect(formula(page)).toHaveText('7+', { timeout: 15_000 });
});

/** Suelta un archivo encima, o lo pega. */
const give = (page: Page, how: 'drop' | 'paste', buffer: Buffer, type = 'image/png') => page.evaluate(([how, text, type]) => {
  const data = new DataTransfer(), target = how === 'drop' ? document.querySelector('.ink-page')! : document.body;
  data.items.add(new File([Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0))], 'captura.png', { type }));
  if (how === 'paste') return void target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  for (const name of ['dragover', 'drop']) target.dispatchEvent(new DragEvent(name, { dataTransfer: data, bubbles: true, cancelable: true }));
}, [how, buffer.toString('base64'), type] as const);

test('una captura se pega o se suelta sobre la hoja, y se rodea como cualquier foto', async ({ page }) => {
  const shot = await paper(page);
  for (const how of ['paste', 'drop'] as const) {
    await give(page, how, shot);
    await expect(page.locator('.ink-shot')).toBeVisible();
    await expect(page.locator('.ink-drop')).toBeHidden();
    await page.getByRole('button', { name: 'Leer entera' }).click();
    await expect(formula(page)).toHaveText('7+7', { timeout: 15_000 });
    await more(page, 'Borrar todo');
  }
  await give(page, 'drop', Buffer.from('hola'), 'text/plain');
  await expect(page.locator('.ink-status')).toHaveText('No se pudo abrir la imagen');
});

test('«Foto» deja elegir de dónde sale la imagen con ratón, y abre la cámara en un móvil', async ({ page, isMobile }) => {
  await fakeCamera(page);
  await more(page, 'Añadir desde una foto o la cámara');
  if (isMobile) return expect(page.locator('.ink-film')).toBeVisible();
  const offer = page.locator('.ink-offer');
  await expect(offer).toContainText('Suelta aquí una imagen');
  await expect(page.locator('.ink-film')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Ajustes de imagen' })).toBeHidden();
  await give(page, 'paste', await paper(page));
  await expect(page.locator('.ink-shot')).toBeVisible();
  await page.getByRole('button', { name: 'Volver a la hoja' }).click();
  await more(page, 'Añadir desde una foto o la cámara');
  await offer.getByRole('button', { name: 'Misma foto' }).click();
  await expect(page.locator('.ink-shot')).toBeVisible();
});

/** Una cámara de mentira que enseña un papel con «7 + 7» arriba y «7» abajo. */
async function fakeCamera(page: Page, works = true): Promise<void> {
  await page.evaluate((ok) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1280, height: 960 }), pen = canvas.getContext('2d')!;
    const paint = (): void => {
      pen.fillStyle = '#d8d4c8';
      pen.fillRect(0, 0, 1280, 960);
      Object.assign(pen, { strokeStyle: '#26315f', lineWidth: 9, lineCap: 'round', lineJoin: 'round' });
      pen.stroke(new Path2D((window as unknown as { scene?: string }).scene ?? 'M250 380h160l-100 230M520 490h150M595 415v150M790 380h160l-100 230M500 720h110l-70 160'));
    };
    setInterval(paint, 40);
    paint();
    const stream = canvas.captureStream(25);
    Object.assign(window, { filming: () => stream.getTracks().some((track) => track.readyState === 'live') });
    navigator.mediaDevices.getUserMedia = () => (ok ? Promise.resolve(stream) : Promise.reject(new Error('no')));
  }, works);
}
const filming = (page: Page) => page.evaluate(() => (window as unknown as { filming(): boolean }).filming());

test('la cámara lee en vivo lo que hay en el recuadro, y se pasa a la hoja', async ({ page }) => {
  await fakeCamera(page);
  await page.getByRole('button', { name: 'Cámara', exact: true }).click();
  await expect(formula(page)).toHaveText('7+7', { timeout: 15_000 });
  // Con el teclado se baja el recuadro hasta la otra línea.
  const focus = page.getByRole('group', { name: 'Recuadro de enfoque' });
  await focus.focus();
  for (let i = 0; i < 17; i++) await page.keyboard.press('ArrowDown');
  await expect(formula(page)).toHaveText('7', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Pasar a la hoja' }).click();
  await expect(page.locator('.ink-film')).toBeHidden();
  await expect(formula(page)).toHaveText('7');
  expect(await filming(page)).toBe(false);
});

test('lo leído en vivo se guarda en las notas sin cerrar la cámara, y se vuelve a abrir', async ({ page }) => {
  await fakeCamera(page);
  await page.getByRole('button', { name: 'Cámara', exact: true }).click();
  await expect(formula(page)).toHaveText('7+7', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Guardar en las notas' }).click();
  await expect(page.locator('.ink-film')).toBeVisible();
  await page.locator('.toast').getByRole('button', { name: 'Añadir nota' }).click();
  await page.keyboard.type('de la pizarra');
  const entry = page.locator('.sheets-entry');
  await expect(entry).toHaveCount(1);
  await expect(entry.locator('.sheets-calculation')).toHaveText('7+7');
  await expect(entry.locator('.sheets-formula')).toHaveText('7+7');
  // La imagen es el recorte del recuadro, no la foto entera.
  await expect.poll(() => entry.locator('canvas').evaluate((canvas: HTMLCanvasElement) => [canvas.width, canvas.height])).toEqual([1152, 288]);
  await entry.getByRole('button', { name: 'Abrir' }).click();
  await expect(page.locator('.ink-film')).toBeHidden();
  await expect(formula(page)).toHaveText('7+7');
  await expect(page.locator('[data-do=clear]')).toBeEnabled();
  await page.reload();
  await page.locator('[data-open-sheets]').first().evaluate((button: HTMLElement) => button.click());
  await expect(entry.getByRole('textbox')).toHaveValue('de la pizarra');
});

test('corregir una guardada cambia su nota, y todo se exporta con su imagen', async ({ page }) => {
  await load(page, 'Cargar foto', await paper(page));
  await page.getByRole('button', { name: 'Leer entera' }).click();
  await expect(formula(page)).toHaveText('7+7', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Guardar en las notas' }).click();
  await formula(page).getByRole('button', { name: '7' }).first().click();
  const other = page.getByRole('group', { name: 'Otras lecturas de este símbolo' }).locator('.key').nth(1), fixed = `${(await other.textContent())!}+7`;
  await other.click();
  await expect(formula(page)).toHaveText(fixed);
  await page.getByRole('button', { name: 'Guardar en las notas' }).click();
  await page.locator('.toast').getByRole('button', { name: 'Añadir nota' }).click();
  await expect(page.locator('.sheets-entry')).toHaveCount(1);
  await expect(page.locator('.sheets-formula')).toHaveText(fixed);
  await expect(page.getByRole('button', { name: 'Revisada' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Ver todas las hojas' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar todo en un .zip' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^astra-\d{4}-\d\d-\d\d\.zip$/);
  const bytes = readFileSync(await file.path());
  expect([bytes.subarray(0, 4).toString('hex'), bytes.includes('images/00002.jpg'), bytes.includes('"reviewed": true'), bytes.includes(Buffer.from('ffd8ff', 'hex'))]).toEqual(['504b0304', true, true, true]);
});

test('una mala lectura se arregla escribiendo el LaTeX, y su nota queda revisada', async ({ page }) => {
  await write(page, seven(60, 40));
  await expect(formula(page)).toHaveText('7');
  await page.getByRole('button', { name: 'Guardar en las notas' }).click();
  await page.getByRole('button', { name: 'Escribir el LaTeX' }).click();
  const field = page.getByRole('textbox', { name: 'LaTeX de la fórmula' });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('7');
  await field.fill('');
  await page.keyboard.type('\\frac{7}{x\\sin y}');
  await expect(formula(page).locator('.math-fraction')).toHaveText('7xsiny');
  await expect(field).toHaveValue('\\frac{7}{x\\sin y}'); // lo tecleado no se toca
  await page.getByRole('button', { name: 'Guardar en las notas' }).click();
  await page.locator('.toast').getByRole('button', { name: 'Añadir nota' }).click();
  await expect(page.locator('.sheets-entry')).toHaveCount(1);
  await expect(page.locator('.sheets-calculation')).toHaveText('\\frac{7}{x\\sin y}');
  await expect(page.getByRole('button', { name: 'Revisada' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(formula(page)).toHaveText('7');
});

const pickFilter = (page: Page, name: string) => page.locator('.ink-chip').getByRole('button', { name, exact: true }).click();
/** El deslizador del filtro elegido, y el ojo que lo pone o lo quita. */
const level = (page: Page) => page.locator('.ink-level').getByRole('slider');
const eyeOf = (page: Page) => page.getByRole('button', { name: 'Usar este filtro' });

test('en modo foto se saca y se lee, y la app recuerda modo y ajustes', async ({ page }) => {
  await fakeCamera(page);
  await page.getByRole('button', { name: 'Cámara', exact: true }).click();
  await page.getByRole('button', { name: 'Foto', exact: true }).click();
  await page.getByRole('button', { name: 'Ajustes de imagen' }).click();
  await pickFilter(page, 'Contraste');
  await level(page).fill('50'); // de 0,5 a 2,5: la mitad es 1,5
  await expect(page.locator('.ink-film video')).toHaveCSS('filter', 'contrast(1.5)');
  await page.getByRole('button', { name: 'Sacar foto' }).click();
  await expect(formula(page)).toHaveText('7+7', { timeout: 15_000 });
  await more(page, 'Borrar todo');
  await page.reload();
  await fakeCamera(page);
  await page.getByRole('button', { name: 'Cámara', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sacar foto' })).toBeVisible();
  await expect(page.locator('.ink-film video')).toHaveCSS('filter', 'contrast(1.5)');
});

test('al enseñar otra fórmula se lee otra vez, y se puede pedir que vuelva a leer', async ({ page }) => {
  await fakeCamera(page);
  await page.getByRole('button', { name: 'Cámara', exact: true }).click();
  await expect(formula(page)).toHaveText('7+7', { timeout: 15_000 });
  await page.evaluate(() => Object.assign(window, { scene: 'M250 380h160l-100 230M520 490h150M595 415v150' }));
  await expect(formula(page)).toHaveText('7+', { timeout: 15_000 });
  // Aunque no haya cambiado nada, y también con la imagen congelada.
  const status = page.locator('.ink-status'), refresh = page.getByRole('button', { name: 'Volver a leer' });
  for (const still of [false, true]) {
    if (still) await page.getByRole('button', { name: 'Congelar' }).click();
    await expect(status).toHaveText('', { timeout: 15_000 });
    await refresh.click();
    await expect(status).toHaveText('Leyendo…');
    await expect(status).toHaveText('', { timeout: 15_000 });
    await expect(formula(page)).toHaveText('7+');
  }
  await page.getByRole('button', { name: 'Volver a la hoja' }).click();
  await expect(refresh).toBeHidden();
});

test('con el móvil tumbado, la cámara y sus controles van uno al lado del otro', async ({ page }) => {
  await fakeCamera(page);
  await page.setViewportSize({ width: 800, height: 360 });
  await page.getByRole('button', { name: 'Cámara', exact: true }).click();
  await page.getByRole('button', { name: 'Congelar' }).click();
  await expect(page.locator('.ink-level')).toBeVisible();
  const film = (await page.locator('.ink-film').boundingBox())!, tools = (await page.locator('.ink-tools').boundingBox())!, result = (await page.locator('.ink-result').boundingBox())!;
  expect([film.height > 300, tools.x >= film.x + film.width, result.y + result.height <= 360]).toEqual([true, true, true]);
});

test('la gráfica enseña lo mismo que se lee, con cualquier filtro', async ({ page }) => {
  // En el servidor de desarrollo los módulos se piden sueltos: así se comparan las dos cuentas sobre la misma imagen.
  const far = await page.evaluate(async () => {
    const at = '/src/calculators/handwriting/', [{ filtered, papersOf }, { createGlass }, { toneOf, activeOf, moved }] = await Promise.all(['filters', 'glass', 'tone'].map((name) => import(`${at}${name}.ts`)));
    const width = 640, height = 400, canvas = Object.assign(document.createElement('canvas'), { width, height }), pen = canvas.getContext('2d')!, shade = pen.createLinearGradient(0, 0, width, height);
    shade.addColorStop(0, '#f0e6c8');
    shade.addColorStop(1, '#8f8a80');
    pen.fillStyle = shade;
    pen.fillRect(0, 0, width, height);
    Object.assign(pen, { strokeStyle: '#23305f', lineWidth: 6, lineCap: 'round' });
    pen.stroke(new Path2D('M120 100h120l-70 200M300 210h110M355 150v120M460 100h120l-70 200'));
    const image = pen.getImageData(0, 0, width, height), glass = createGlass(), unit = 0.8, out: Record<string, number[]> = {};
    const tones: Record<string, unknown> = Object.fromEntries(Object.entries({ bright: 1.4, contrast: 2, gamma: 0.5, paper: 0.5, edges: 0.6, smooth: 2.5, blur: 2.6, sharp: 2 }).map(([kind, value]) => [kind, toneOf({ [kind]: value })]));
    tones['todos'] = toneOf({ paper: 0.3, edges: 0.4, smooth: 1.5, blur: 1.5, sharp: 1.5, bright: 1.2, contrast: 1.4, gamma: 0.7 });
    tones['otro orden'] = moved(moved(tones['todos'], 'bright', -1), 'bright', -1);
    for (const [name, tone] of Object.entries(tones)) {
      const steps = activeOf(tone), read = filtered(image, tone, unit).light as Uint8Array, shown = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')!;
      shown.drawImage(glass.draw({ source: canvas, width, height, still: true, part: { x: 0, y: 0, width: 1, height: 1 } }, steps, unit, papersOf(image, steps, unit)), 0, 0);
      const { data } = shown.getImageData(0, 0, width, height), away = Array.from(read, (light, i) => Math.abs(light - data[i * 4]!)).sort((a, b) => a - b);
      out[name] = [away.reduce((sum, value) => sum + value, 0) / away.length, away[Math.floor(away.length * 0.99)]!];
    }
    return out;
  });
  for (const [name, [mean, most]] of Object.entries(far)) expect([name, mean! < 1.5, most! <= 6, mean, most]).toEqual([name, true, true, mean, most]);
});

/** Los filtros, como se ven: su nombre en el orden en que se aplican. */
const stack = (page: Page) => page.locator('.ink-chip').allTextContents();

test('la cámara se congela, y con la imagen quieta se cambian filtros y se vuelve a leer', async ({ page }) => {
  await fakeCamera(page);
  await page.getByRole('button', { name: 'Cámara', exact: true }).click();
  await expect(formula(page)).toHaveText('7+7', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Congelar' }).click();
  await expect(page.getByRole('button', { name: 'Seguir' })).toBeVisible();
  await expect.poll(() => page.locator('.ink-film video').evaluate((video: HTMLVideoElement) => video.paused)).toBe(true);
  expect(await filming(page)).toBe(true);
  // Quieta, pero no muerta: el recuadro se mueve y se lee lo que queda dentro, con otros filtros.
  // Los ajustes se abren solos, y la cámara sigue ocupando buena parte de la pantalla.
  const seen = page.locator('.ink-seen');
  await expect(level(page)).toBeVisible();
  await expect(seen).toBeVisible();
  expect((await page.locator('.ink-film').boundingBox())!.height).toBeGreaterThan(page.viewportSize()!.height * 0.45);
  // Se parte de la imagen de la cámara, en color, y sobre ella se ponen los filtros.
  await page.getByRole('button', { name: 'Sin filtros' }).click();
  const colored = () => seen.evaluate((canvas: HTMLCanvasElement) => { const [red, , blue] = canvas.getContext('2d')!.getImageData(5, 5, 1, 1).data; return red! - blue!; });
  await expect.poll(colored).toBeGreaterThan(8);
  await pickFilter(page, 'Quitar papel');
  await level(page).fill('30');
  await expect.poll(colored).toBe(0);
  const focus = page.getByRole('group', { name: 'Recuadro de enfoque' });
  await focus.focus();
  for (let i = 0; i < 17; i++) await page.keyboard.press('ArrowDown');
  await expect(formula(page)).toHaveText('7', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Seguir' }).click();
  await expect.poll(() => page.locator('.ink-film video').evaluate((video: HTMLVideoElement) => video.paused)).toBe(false);
  await page.getByRole('button', { name: 'Pasar a la hoja' }).click();
  await expect(formula(page)).toHaveText('7');
  expect(await filming(page)).toBe(false);
});

test('los filtros se ordenan y se ocultan como capas, y se recuerdan', async ({ page }) => {
  await give(page, 'paste', await paper(page));
  await page.getByRole('button', { name: 'Ajustes de imagen' }).click();
  await expect(page.locator('[data-do=auto]')).toHaveAttribute('aria-pressed', 'true');
  const shot = page.locator('.ink-shot'), look = () => shot.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL()), plain = await look();
  await pickFilter(page, 'Desenfoque');
  await level(page).fill('100');
  await expect(page.locator('[data-do=auto]')).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(look).not.toBe(plain);
  await eyeOf(page).click();
  await expect.poll(look).toBe(plain);
  await expect(level(page)).toHaveValue('100');
  const before = await stack(page);
  await page.getByRole('button', { name: 'Aplicarlo antes' }).click();
  const after = await stack(page);
  expect([after.indexOf('Desenfoque'), [...after].sort()]).toEqual([before.indexOf('Desenfoque') - 1, [...before].sort()]);
  await page.reload();
  await give(page, 'paste', await paper(page));
  await page.getByRole('button', { name: 'Ajustes de imagen' }).click();
  expect(await stack(page)).toEqual(after);
  await pickFilter(page, 'Desenfoque');
  await expect(eyeOf(page)).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Sin filtros' }).click();
  await expect.poll(() => stack(page)).toEqual(before);
});

test('una foto se vectoriza: se ven los trazos limpios, y pasan a la hoja con su grosor', async ({ page }) => {
  await give(page, 'paste', await paper(page));
  await page.getByRole('button', { name: 'Ajustes de imagen' }).click();
  await pickFilter(page, 'Vectorizar');
  // El papel tenía una sombra; ya vectorizado, su fondo es blanco del todo.
  const shot = page.locator('.ink-shot'), corner = () => shot.evaluate((canvas: HTMLCanvasElement) => { const { width, height } = canvas, scale = Math.min(width / 2400, height / 1600); return [...canvas.getContext('2d')!.getImageData(Math.round(width / 2 + 1100 * scale), Math.round(height / 2 + 700 * scale), 1, 1).data.slice(0, 3)]; });
  await expect.poll(corner, { timeout: 10_000 }).toEqual([255, 255, 255]);
  await page.getByRole('button', { name: 'Leer entera' }).click();
  await expect(formula(page)).toHaveText('7+7', { timeout: 15_000 });
  const nibs = await page.evaluate(() => JSON.parse(localStorage.getItem('astra.handwriting.page')!).nibs as number[][]);
  expect(nibs.length).toBeGreaterThan(0);
  // Guardado, un lápiz es su tamaño, en negativo si viene de una foto, y lo que aprieta en cada punto.
  expect(nibs.every(([size, ...force]) => size! < 0 && force.length > 1)).toBe(true);
});

test('en papel cuadriculado, el ajuste automático quita la cuadrícula y se lee lo escrito', async ({ page }) => {
  const squared = Buffer.from(await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1600, height: 1200 }), pen = canvas.getContext('2d')!;
    pen.fillStyle = '#efe6cc';
    pen.fillRect(0, 0, 1600, 1200);
    Object.assign(pen, { strokeStyle: '#8d7355', lineWidth: 3 });
    for (let at = 25; at < 1600; at += 62) pen.stroke(new Path2D(`M${at} 0l20 1200M0 ${at}l1600 -24`));
    Object.assign(pen, { strokeStyle: '#1c2452', lineWidth: 9, lineCap: 'round', lineJoin: 'round' });
    pen.stroke(new Path2D('M400 450h170l-105 260M680 590h170M765 505v170M980 450h170l-105 260'));
    return canvas.toDataURL('image/png').split(',')[1]!;
  }), 'base64');
  await give(page, 'paste', squared);
  await page.getByRole('button', { name: 'Ajustes de imagen' }).click();
  await expect(page.locator('.ink-chip').filter({ hasText: 'Quitar cuadrícula' })).toHaveAttribute('data-state', 'active', { timeout: 10_000 });
  await page.getByRole('button', { name: 'Leer entera' }).click();
  await expect(formula(page)).toHaveText('7+7', { timeout: 15_000 });
});

test('al ir a otra calculadora la cámara se apaga, y sin permiso lo dice', async ({ page }) => {
  await fakeCamera(page);
  await page.getByRole('button', { name: 'Cámara', exact: true }).click();
  await expect(page.locator('.ink-film video')).toBeVisible();
  await page.evaluate(() => { location.hash = 'standard'; });
  await expect.poll(() => filming(page)).toBe(false);
  await page.evaluate(() => { location.hash = 'handwriting'; });
  await fakeCamera(page, false);
  await page.getByRole('button', { name: 'Cámara', exact: true }).click();
  await expect(page.locator('.ink-status')).toHaveText('No se pudo abrir la cámara');
  await expect(page.getByRole('button', { name: 'Cargar foto' })).toBeVisible();
});

test('una foto sin nada escrito o un archivo que no es una imagen lo dicen', async ({ page }) => {
  await load(page, 'Cargar foto', await paper(page, false));
  await page.getByRole('button', { name: 'Leer entera' }).click();
  await expect(page.locator('.ink-status')).toHaveText('No se ve nada escrito en la foto');
  await page.getByRole('button', { name: 'Volver a la hoja' }).click();
  await load(page, 'Cargar foto', Buffer.from('hola'));
  await expect(page.locator('.ink-status')).toHaveText('No se pudo abrir la imagen');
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

test('una corrección sigue puesta al escribir más', async ({ page }) => {
  await write(page, seven(30, 40));
  await formula(page).getByRole('button', { name: '7' }).click();
  const others = page.getByRole('group', { name: 'Otras lecturas de este símbolo' }).locator('.key');
  const other = (await others.nth(1).textContent())!;
  await others.nth(1).click();
  await expect(formula(page)).toHaveText(other);
  await write(page, ...plus(85, 44), seven(150, 40));
  await expect(formula(page)).toHaveText(`${other}+7`);
});

test('tocar al lado de un símbolo elige el más cercano', async ({ page }) => {
  await write(page, seven(60, 40));
  const box = (await formula(page).getByRole('button', { name: '7' }).boundingBox())!;
  await page.mouse.click(box.x + box.width + 12, box.y + box.height / 2);
  await expect(page.getByRole('group', { name: 'Otras lecturas de este símbolo' })).toBeVisible();
});

/** Dibuja ese LaTeX en la pantalla y mide, en tamaños de letra, dónde queda cada cosa. El eje es el centro del «=». */
const measure = (page: Page, latex: string) => page.evaluate(async (text) => {
  const { draw, settle } = await import(/* @vite-ignore */ '/src/ui/math.ts' as string);
  const { boxOf } = await import(/* @vite-ignore */ '/src/calculators/handwriting/tex.ts' as string);
  const root = document.querySelector<HTMLElement>('.ink-formula')!;
  root.replaceChildren(draw(boxOf(text.split(' '))));
  settle(root);
  const size = parseFloat(getComputedStyle(root).fontSize);
  const rect = (selector: string, n = 0) => {
    const { top, bottom, left, right, height } = root.querySelectorAll(selector)[n]!.getBoundingClientRect();
    return { top: top / size, bottom: bottom / size, left: left / size, right: right / size, height: height / size, middle: (top + bottom) / 2 / size };
  };
  const line = document.createElement('span'); // apoyado en la línea base, con el alto de media x: su borde de arriba es el eje
  line.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:middle';
  root.querySelector('.math-row')!.append(line);
  const axis = line.getBoundingClientRect().top / size;
  const has = (selector: string) => root.querySelector(selector) !== null;
  return {
    axis,
    sign: has('.math-big') ? rect('.math-big') : null, limits: has('.math-limits') ? [rect('.math-limits > span', 1), rect('.math-limits > span', 2)] : [],
    bar: has('.math-fraction') ? root.querySelector('.math-fraction')!.lastElementChild!.getBoundingClientRect().top / size : null, // la de fuera
    fonts: [...root.querySelectorAll('.math-text')].map((element) => parseFloat(getComputedStyle(element).fontSize) / size), texts: [...root.querySelectorAll('.math-text')].map((_, n) => rect('.math-text', n)),
  };
}, latex);

test.describe('la fórmula limpia se compone como en LaTeX', () => {
  test('el sumatorio y la raya de la fracción quedan centrados en el eje', async ({ page }) => {
    const { axis, sign, bar } = await measure(page, '\\sum _ { k = 1 } ^ { n } k = \\frac { n ( n + 1 ) } { 2 }');
    expect(Math.abs(sign!.middle - axis)).toBeLessThan(0.03);
    expect(Math.abs(bar! - axis)).toBeLessThan(0.05);
  });
  test('los dos límites quedan a la misma distancia, cerca y sin tocarse', async ({ page }) => {
    const { sign, limits: [above, below] } = await measure(page, '\\sum _ { k = 1 } ^ { n } k');
    const gaps = [sign!.top - above!.bottom, below!.top - sign!.bottom];
    for (const gap of gaps) { expect(gap).toBeGreaterThan(0.05); expect(gap).toBeLessThan(0.25); }
    expect(Math.abs(gaps[0]! - gaps[1]!)).toBeLessThan(0.02);
  });
  test('el eje no se mueve aunque una parte de la fracción sea más alta', async ({ page }) => {
    const { axis, bar } = await measure(page, 'x + \\frac { \\frac { a } { b } } { 2 }');
    expect(Math.abs(bar! - axis)).toBeLessThan(0.05);
  });
  test('proporciones: letra entera en la fracción, 0,7 en límites y exponentes, y un sumatorio de 1,4', async ({ page }) => {
    const { fonts, sign } = await measure(page, '\\sum ^ { n } x ^ { 2 } + \\frac { a } { b }');
    expect(fonts.map((value) => Number(value.toFixed(2)))).toEqual([0.7, 1, 0.7, 1, 1, 1]); // n x 2 + a b
    expect(sign!.height).toBeCloseTo(1.4, 1);
  });
  test('las letras de una línea se apoyan en la misma base, también junto a exponentes y raíces', async ({ page }) => {
    const { texts } = await measure(page, 'a + x _ { i } ^ { 2 } + \\sqrt { a } + a ^ { 2 }');
    const [a, , x, , , , inRoot, , last] = texts.map(({ bottom }) => bottom);
    for (const other of [x, inRoot, last]) expect(Math.abs(other! - a!)).toBeLessThan(0.02);
  });
  test('un acento queda igual de cerca de una letra baja que de una alta', async ({ page }) => {
    for (const accent of ['\\hat', '\\vec', '\\dot', '\\tilde']) {
      for (const letter of ['x', 'b', 'A', 'y']) {
        await measure(page, `${accent} { ${letter} } + 1`);
        // De la tinta de la letra a la del acento.
        const gap = await page.evaluate(() => {
          const pen = document.createElement('canvas').getContext('2d')!;
          const [base, mark] = [...document.querySelectorAll<HTMLElement>('.ink-formula .math-accent .math-text')].map((element) => {
            const { fontStyle, fontSize, fontFamily } = getComputedStyle(element);
            pen.font = `${fontStyle} 200px ${fontFamily}`;
            const { actualBoundingBoxAscent, actualBoundingBoxDescent } = pen.measureText(element.textContent!);
            const range = document.createElement('span');
            range.style.cssText = 'display:inline-block;width:0;height:0';
            element.append(range);
            const baseline = range.getBoundingClientRect().bottom, size = parseFloat(fontSize) / 200;
            return { top: baseline - actualBoundingBoxAscent * size, bottom: baseline + actualBoundingBoxDescent * size };
          });
          return (base!.top - mark!.bottom) / parseFloat(getComputedStyle(document.querySelector('.ink-formula')!).fontSize);
        });
        expect(gap, `${accent} ${letter}`).toBeGreaterThan(0.04);
        expect(gap, `${accent} ${letter}`).toBeLessThan(0.12);
      }
    }
  });
  test('los límites de una integral siguen su inclinación, igual de cerca de cada extremo', async ({ page }) => {
    for (const sign of ['\\int', '\\iint', '\\oint']) {
      const { sign: at, texts: [below, above] } = await measure(page, `${sign} _ { 0 } ^ { 1 } x`).then((all) => ({ ...all, texts: [...all.texts].slice(0, 2).sort((a, b) => b.top - a.top) }));
      const lean = above!.left - below!.left;
      expect(lean, sign).toBeGreaterThan(0.3);
      expect(lean, sign).toBeLessThan(0.5);
      expect(Math.abs((above!.middle - at!.top) - (at!.bottom - below!.middle)), sign).toBeLessThan(0.12);
      // El de abajo se mete bajo el gancho, sin llegar al pie.
      expect(below!.left - at!.left, sign).toBeGreaterThan(0.4);
    }
    const { texts: [alone], sign } = await measure(page, '\\int _ { C } x');
    expect(alone!.left).toBeLessThan(sign!.right - 0.2);
  });
  test('una integral doble es un signo grande, y dos seguidas se juntan', async ({ page }) => {
    const { sign: single } = await measure(page, '\\int x');
    const { sign: double } = await measure(page, '\\iint x');
    expect(double!.height).toBeCloseTo(single!.height, 1);
    expect(double!.right - double!.left).toBeGreaterThan((single!.right - single!.left) * 1.3);
    await measure(page, '\\int \\int _ { S } x');
    const [first, second] = await page.locator('.ink-formula .math-big').evaluateAll((signs) => signs.map((element) => element.getBoundingClientRect().left / parseFloat(getComputedStyle(element).fontSize)));
    expect(second! - first!).toBeGreaterThan(0.35);
    expect(second! - first!).toBeLessThan(0.55);
  });
  test('la barra de «evaluado en» mide lo que tiene delante', async ({ page }) => {
    await measure(page, '\\frac { d y } { d x } | _ { x = 0 }');
    const [fraction, bar] = await page.evaluate(() => ['.math-fraction', '.math-index .math-text'].map((selector) => document.querySelector(`.ink-formula ${selector}`)!.getBoundingClientRect().height));
    expect(bar! / fraction!).toBeGreaterThan(0.9);
    expect(bar! / fraction!).toBeLessThan(1.4);
  });
  test('la comilla de derivada se nota y no toca ni la letra ni el paréntesis', async ({ page }) => {
    for (const primes of ['\\prime', '\\prime \\prime']) {
      await measure(page, `f ^ { ${primes} } ( x )`);
      const [letter, ...rest] = await page.evaluate(() => {
        const pen = document.createElement('canvas').getContext('2d')!, unit = parseFloat(getComputedStyle(document.querySelector('.ink-formula')!).fontSize);
        return [...document.querySelectorAll<HTMLElement>('.ink-formula .math-text')].map((element) => {
          const { fontStyle, fontWeight, fontSize, fontFamily } = getComputedStyle(element), size = parseFloat(fontSize) / 200 / unit;
          pen.font = `${fontStyle} ${fontWeight} 200px ${fontFamily}`;
          const { actualBoundingBoxAscent, actualBoundingBoxDescent, actualBoundingBoxLeft, actualBoundingBoxRight } = pen.measureText(element.textContent!);
          const left = element.getBoundingClientRect().left / unit;
          return { text: element.textContent, height: (actualBoundingBoxAscent + actualBoundingBoxDescent) * size, left: left - actualBoundingBoxLeft * size, right: left + actualBoundingBoxRight * size };
        });
      });
      const marks = rest.filter(({ text }) => text === '′'), open = rest.find(({ text }) => text === '(')!;
      // Ni como un exponente, que apenas se ve (0,17), ni tanto que pese más que la letra (0,38).
      for (const { height } of marks) { expect(height).toBeGreaterThan(0.23); expect(height).toBeLessThan(0.32); }
      expect(marks[0]!.left - letter!.right).toBeGreaterThan(0);
      expect(open.left - marks.at(-1)!.right).toBeGreaterThan(0.02);
    }
  });
  test('las barras de un determinante cubren la matriz, y las de un valor absoluto no crecen', async ({ page }) => {
    const { texts: [bar, ...inside] } = await measure(page, '| \\begin { m a t r i x } a & b \\ c & d \\end { m a t r i x } |');
    expect(bar!.height).toBeGreaterThan(inside[2]!.bottom - inside[0]!.top - 0.6);
    expect(inside.at(-1)!.height).toBeCloseTo(bar!.height, 1);
    const { texts: [plain] } = await measure(page, '| x |');
    expect(plain!.height).toBeLessThan(1.6);
  });
  test('un signo tachado lleva la raya en su centro', async ({ page }) => {
    for (const sign of ['\\ne', '\\not <']) {
      await measure(page, `a ${sign} b`);
      // Se fotografía el signo: la raya cruza por el medio, así que las dos mitades tienen casi la misma tinta.
      const shot = await page.locator('.ink-formula .math-struck').screenshot();
      const [left, right] = await page.evaluate(async (data) => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob()), pen = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
        pen.drawImage(image, 0, 0);
        const { data: dots } = pen.getImageData(0, 0, image.width, image.height), dark = dots[0]!;
        const ink = [0, 0];
        for (let i = 0; i < dots.length; i += 4) if (Math.abs(dots[i]! - dark) > 90) ink[((i / 4) % image.width) < image.width / 2 ? 0 : 1]!++;
        return ink as [number, number];
      }, shot.toString('base64'));
      expect(left / right, sign).toBeGreaterThan(0.55);
      expect(left / right, sign).toBeLessThan(1.8);
    }
  });
  test('la flecha de un vector cubre sus dos letras', async ({ page }) => {
    const { texts: [a, b, arrow] } = await measure(page, '\\vec { A B }');
    expect(arrow!.right - arrow!.left).toBeGreaterThan((b!.right - a!.left) * 0.8);
    expect(Math.abs((arrow!.left + arrow!.right) / 2 - (a!.left + b!.right) / 2)).toBeLessThan(0.15);
  });
  test('una coma deja hueco detrás, salvo la decimal', async ({ page }) => {
    const gap = async (latex: string): Promise<number> => { const { texts } = await measure(page, latex); return texts[2]!.left - texts[1]!.right; };
    expect(await gap('3 , 1 4')).toBeLessThan(0.05);
    expect(await gap('x , y')).toBeGreaterThan(0.15);
  });
  test('lo que lleva un límite va debajo y centrado, sin mover la línea', async ({ page }) => {
    await measure(page, 'x + l i m _ { n } x');
    const at = await page.evaluate(() => {
      const size = parseFloat(getComputedStyle(document.querySelector('.ink-formula')!).fontSize);
      const box = (selector: string, n = 0) => { const { left, right, top, bottom } = document.querySelectorAll(`.ink-formula ${selector}`)[n]!.getBoundingClientRect(); return { left: left / size, right: right / size, top: top / size, bottom: bottom / size, middle: (left + right) / 2 / size }; };
      const base = (selector: string) => { const mark = document.createElement('span'); mark.style.cssText = 'display:inline-block;width:0;height:0'; document.querySelector(`.ink-formula ${selector}`)!.append(mark); const { bottom } = mark.getBoundingClientRect(); mark.remove(); return bottom / size; };
      return { drop: base('.math-named > span + span .math-text') - base('.math-name .math-upright'), name: box('.math-name'), below: box('.math-named > span + span'), letter: box('.math-named > span + span .math-text'), first: box('> .math-row > span:first-child > .math-text'), next: box('> .math-row > span:nth-last-child(2) > .math-text') }; // la última es la marca del eje
    });
    // De línea base a línea base. TeX pone 0,6 (su parámetro ξ12) o algo más si lo de debajo es alto.
    expect(at.drop).toBeGreaterThan(0.6);
    expect(at.drop).toBeLessThan(0.72);
    expect(Math.abs(at.letter.middle - at.name.middle)).toBeLessThan(0.03);
    expect(at.next.left - at.name.right).toBeGreaterThan(0.12);
    expect(Math.abs(at.next.bottom - at.first.bottom)).toBeLessThan(0.02);
  });
  test('un acento va centrado sobre lo alto de la letra', async ({ page }) => {
    for (const letter of ['x', 'v', 'A', 'y']) {
      await measure(page, `\\hat { ${letter} }`);
      const off = await page.evaluate(() => {
        const [base, mark] = [...document.querySelectorAll<HTMLElement>('.ink-formula .math-accent .math-text')];
        // Se pinta la letra en grande y se mira dónde está la tinta de su parte de arriba.
        const { fontFamily, fontSize } = getComputedStyle(base!), canvas = document.createElement('canvas'), pen = canvas.getContext('2d')!, size = parseFloat(fontSize);
        canvas.width = canvas.height = 400;
        pen.font = `italic 200px ${fontFamily}`;
        pen.fillText(base!.textContent!, 100, 250);
        const { data } = pen.getImageData(0, 0, 400, 400), inked = (x: number, y: number): boolean => data[(y * 400 + x) * 4 + 3]! > 128;
        const rows = Array.from({ length: 400 }, (_, y) => Array.from({ length: 400 }, (_, x) => x).filter((x) => inked(x, y)));
        const top = rows.findIndex((row) => row.length > 0), high = rows.slice(top, top + 12).flat();
        const peak = base!.getBoundingClientRect().left / size + ((Math.min(...high) + Math.max(...high)) / 2 - 100) / 200;
        const { left, right } = mark!.getBoundingClientRect();
        return (left + right) / 2 / size - peak;
      });
      expect(Math.abs(off), letter).toBeLessThan(0.08);
    }
  });
  test('las cursivas no se meten en los paréntesis', async ({ page }) => {
    for (const letter of ['f', 'x', 'V', 'd', 'g', 'y', 'j']) {
      await measure(page, `( ${letter} ) ( x )`);
      // El hueco entre la tinta de una y otra, no entre sus cajas.
      const gaps = await page.evaluate(() => {
        const pen = document.createElement('canvas').getContext('2d')!;
        const [open, inside, close] = [...document.querySelectorAll<HTMLElement>('.ink-formula .math-text')].map((element) => {
          const { fontStyle, fontSize, fontFamily } = getComputedStyle(element);
          pen.font = `${fontStyle} 200px ${fontFamily}`;
          const size = parseFloat(fontSize);
          const { actualBoundingBoxLeft, actualBoundingBoxRight } = pen.measureText(element.textContent!);
          const { left } = element.getBoundingClientRect();
          return { left: left / size - actualBoundingBoxLeft / 200, right: left / size + actualBoundingBoxRight / 200 };
        });
        return [inside!.left - open!.right, close!.left - inside!.right];
      });
      for (const gap of gaps) { expect(gap, letter).toBeGreaterThan(0.045); expect(gap, letter).toBeLessThan(0.3); }
    }
  });
  test('los paréntesis crecen con lo que encierran', async ({ page }) => {
    const { texts: small } = await measure(page, '( x )');
    const { texts: large } = await measure(page, '( \\frac { a } { b } )');
    expect(large[0]!.height).toBeGreaterThan(small[0]!.height * 1.5);
    expect(large.at(-1)!.height).toBeCloseTo(large[0]!.height, 1);
    const { texts: raised } = await measure(page, '( \\frac { a } { b } ) ^ { 2 }'); // ( a b ) 2
    expect(raised[3]!.height).toBeCloseTo(raised[0]!.height, 1);
    expect(raised[4]!.middle).toBeLessThan(raised[1]!.bottom); // el 2, a la altura del numerador
  });
});

test('se deshace, se tacha y se borra', async ({ page }) => {
  await write(page, seven(30, 40), seven(75, 40));
  await expect(formula(page)).toHaveText('77');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(formula(page)).toHaveText('7');
  await write(page, seven(75, 40));
  await write(page, Array.from({ length: 9 }, (_, i): [number, number] => [i % 2 ? 120 : 65, 40 + i * 6]));
  await expect(formula(page)).toHaveText('7');
  await more(page, 'Borrar todo');
  await expect(formula(page)).toBeEmpty();
  await expect(page.getByRole('button', { name: 'Copiar LaTeX' })).toBeDisabled();
});

test('lo escrito sigue ahí al volver a abrir', async ({ page }) => {
  await write(page, seven(30, 40));
  await expect(formula(page)).toHaveText('7');
  await page.reload();
  await expect(formula(page)).toHaveText('7');
});

test('si el modelo grande no carga, lee el pequeño', async ({ page }) => {
  await page.route('**/*.onnx*', (route) => route.abort());
  await page.reload();
  await expect(page.locator('[data-calculator=handwriting][data-mounted] .ink-canvas canvas').first()).toBeVisible();
  await expect(page.locator('.ink-status')).toBeEmpty();
  await write(page, seven(30, 40), ...plus(85, 44), seven(150, 40));
  await expect(formula(page)).toHaveText('7+7');
  await expect(page.locator('.ink')).toHaveAttribute('data-reader', 'strokes');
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
    // En la barra y en cada panel, todo cabe a lo ancho.
    for (const name of ['pen', 'shapes', 'menu', 'paper', 'layers']) {
      if (name === 'paper' || name === 'layers') await more(page, name === 'paper' ? 'Papel' : 'Capas');
      else await page.locator(`[data-do="${name === 'pen' ? 'pen' : `panel:${name}`}"]`).first().click();
      const wide = await page.locator('.ink-head button:visible').evaluateAll((all) => all.filter((each) => { const { left, right, width } = each.getBoundingClientRect(); return left < 0 || right > innerWidth || width < 24; }).length);
      expect([name, wide, await page.locator('.ink-panel:visible').evaluate((panel) => panel.scrollWidth - panel.clientWidth)]).toEqual([name, 0, 0]);
      if (name === 'menu' || name === 'paper') await page.getByRole('button', { name: 'Más', exact: true }).click();
    }
    const copy = (await page.getByRole('button', { name: 'Copiar LaTeX' }).boundingBox())!;
    expect(copy.y + copy.height).toBeLessThanOrEqual(height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test('con ratón, el cursor cambia con la herramienta y con lo que tiene debajo', async ({ page }) => {
  const canvas = page.locator('.ink-canvas'), cursor = () => canvas.evaluate((host) => getComputedStyle(host).cursor), box = (await canvas.boundingBox())!;
  const take = (name: string) => page.locator(`[data-do="tool:${name}"]`).first().click(), over = (x: number, y: number) => page.mouse.move(box.x + x, box.y + y);
  // El lápiz, el modo dibujo y cada figura tienen el suyo.
  const pen = await cursor();
  expect(pen).toContain('url(');
  await page.locator('[data-do=sketching]').click();
  const sketch = await cursor();
  await page.locator('[data-do=sketching]').click();
  await page.locator('[data-do="panel:shapes"]').first().click();
  await take('ellipse');
  expect(new Set([pen, sketch, await cursor()]).size).toBe(3);
  await take('eraser');
  expect(await cursor()).toContain('url(');
  await take('hand');
  expect(await cursor()).toBe('grab');
  await over(200, 200);
  await page.mouse.down();
  expect(await cursor()).toBe('grabbing');
  await page.mouse.up();
  expect(await cursor()).toBe('grab');
  await page.locator('[data-do="panel:shapes"]').first().click();
  await take('box');
  await write(page, [[60, 100], [160, 180]]);
  await take('select');
  await over(250, 300);
  await expect.poll(cursor).toBe('default');
  await over(100, 100);
  await expect.poll(cursor).toBe('pointer');
  await page.mouse.down();
  await page.mouse.up();
  await over(110, 140);
  await expect.poll(cursor).toBe('move');
  await over(56, 96);
  await expect.poll(cursor).toBe('nwse-resize');
  await over(164, 96);
  await expect.poll(cursor).toBe('nesw-resize');
  // La barra espaciadora presta la mano, y al soltarla vuelve lo que había.
  await over(250, 300);
  await page.locator('.ink-canvas').evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.down(' ');
  await expect.poll(cursor).toBe('grab');
  await page.keyboard.up(' ');
  await expect.poll(cursor).toBe('default');
});

test('en una pantalla ancha las herramientas van en la barra del título, y el papel gana su fila', async ({ page }) => {
  const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
  for (const [width, height] of [[840, 600], [1920, 1000], [900, 400]] as const) {
    await page.setViewportSize({ width, height });
    const bar = await box('.ink .app-bar'), tools = await box('.ink-pens'), title = await page.locator('.ink .app-bar h1').evaluate((each) => { const range = document.createRange(); range.selectNodeContents(each); return range.getBoundingClientRect().right; });
    expect([tools.y >= bar.y, tools.y + tools.height <= bar.y + bar.height]).toEqual([true, true]);
    expect(tools.x).toBeGreaterThan(title);
    expect(tools.x + tools.width).toBeLessThan((await box('.ink .app-bar [data-theme-toggle]')).x);
    expect((await box('.ink-page')).y).toBeCloseTo(bar.y + bar.height, 0);
    // Lo desplegado cabe y sigue encima del papel, y la barra se puede pulsar.
    await page.locator('[data-do="panel:shapes"]').first().click();
    const panel = await box('.ink-shapes');
    expect([panel.width > 400, panel.y >= bar.y + bar.height - 1, panel.x >= 0]).toEqual([true, true, true]);
    await page.locator('[data-do="panel:shapes"]').first().click();
    await page.locator('.ink .app-bar [data-lang-toggle]').click({ trial: true });
    await page.locator('.ink .app-bar [popovertarget=nav]').click({ trial: true });
  }
  await page.setViewportSize({ width: 393, height: 800 });
  expect((await box('.ink-pens')).y).toBeGreaterThanOrEqual((await box('.ink .app-bar')).height);
});

test('escribir y borrar muchas veces no acumula nodos', async ({ page }) => {
  const count = () => page.locator('[data-calculator=handwriting] *').count();
  await write(page, seven(30, 40));
  await expect(formula(page)).toHaveText('7');
  await expect(page.locator('.ink-tag')).toHaveCount(1);
  const before = await count();
  for (let i = 0; i < 10; i++) {
    await more(page, 'Borrar todo');
    await write(page, seven(30, 40));
  }
  await expect(formula(page)).toHaveText('7');
  await expect(page.locator('.ink-tag')).toHaveCount(1);
  expect(await count()).toBe(before);
});
