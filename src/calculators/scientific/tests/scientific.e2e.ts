import { expect, test, type Page } from '@playwright/test';

const SLACK = process.env['CI'] ? 3 : 1; // las máquinas de GitHub son compartidas y más lentas

const root = '[data-calculator=scientific]';
const value = (page: Page) => page.locator(`${root} .calc-value`);
const expression = (page: Page) => page.locator(`${root} .calc-expression`);
const key = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto('/#scientific');
  await expect(key(page, 'Grados')).toHaveAttribute('aria-pressed', 'true'); // montada
});

test('calcula pulsando teclas y escribe la expresión', async ({ page }) => {
  for (const name of ['3', '0', 'Seno', 'Sumar', '2', 'Coma decimal', '5']) await key(page, name).click();
  await expect(expression(page)).toHaveText('sin(30°) +');
  await expect(value(page)).toHaveText('2,5');
  await key(page, 'Calcular').click();
  await expect(value(page)).toHaveText('3');
});

test('se maneja entera con el teclado físico', async ({ page }) => {
  await page.keyboard.type('(1234*3)-2468');
  await page.keyboard.press('Enter');
  await expect(value(page)).toHaveText('1.234');
  await page.keyboard.type('9@+0,1+0.2=');
  await expect(value(page)).toHaveText('3,3');
});

test('2ª y HYP cambian las teclas en su sitio', async ({ page }) => {
  const before = await key(page, 'Seno').boundingBox();
  await key(page, '2ª función: inversas y variantes').click();
  await expect(key(page, 'Seno')).toBeHidden();
  expect(await key(page, 'Arcoseno').boundingBox()).toEqual(before);
  await key(page, 'Funciones hiperbólicas').click();
  expect(await key(page, 'Arcoseno hiperbólico').boundingBox()).toEqual(before);
  await key(page, '2ª función: inversas y variantes').click();
  await expect(key(page, 'Seno hiperbólico')).toBeVisible();
});

test('la unidad de ángulo cambia el resultado y se recuerda, igual que la notación', async ({ page }) => {
  await key(page, 'Radianes').click();
  await key(page, 'Notación científica').click();
  await key(page, 'Número pi').click();
  await key(page, 'Coseno').click();
  await expect(value(page)).toHaveText('-1e+0');
  await page.reload();
  await expect(key(page, 'Radianes')).toHaveAttribute('aria-pressed', 'true');
  await expect(key(page, 'Notación científica')).toHaveAttribute('aria-pressed', 'true');
});

test('explica un resultado imposible y se recupera', async ({ page }) => {
  await page.keyboard.type('90t');
  await expect(page.getByRole('alert')).toHaveText('El resultado no está definido');
  await page.keyboard.type('4');
  await expect(value(page)).toHaveText('4');
});

test('al cambiar de idioma cambian nombres, comas y lo que se está escribiendo', async ({ page }) => {
  await page.keyboard.type('1234.5');
  await expect(value(page)).toHaveText('1.234,5');
  await page.getByRole('button', { name: /^Idioma:/ }).click();
  await expect(value(page)).toHaveText('1,234.5');
  await expect(key(page, 'Sine')).toBeVisible();
  await expect(key(page, 'Decimal point')).toHaveText('.');
  await expect(key(page, '2nd function: inverses and variants')).toHaveText('2nd');
  const tooltips = await page.locator(`${root} button`).evaluateAll((all) => all.map((el) => el.getAttribute('title') ?? '').join(' '));
  expect(tooltips).not.toMatch(/[áéíóúñ]| de |ª/i);
});

test('se puede pulsar entre dos cifras para insertar o borrar ahí', async ({ page }) => {
  const between = (text: string) => value(page).evaluate((el, before) => { // punto entre dos cifras
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let left = before.length;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const length = node.textContent!.length;
      if (left <= length && left > 0) {
        const range = document.createRange();
        range.setStart(node, left - 1);
        range.setEnd(node, left);
        const box = range.getBoundingClientRect();
        return { x: box.right, y: box.top + box.height / 2 };
      }
      left -= length;
    }
    throw new Error('fuera del número');
  }, text);
  const caret = value(page).locator('.calc-before');
  const visible = () => caret.evaluate((el) => {
    const style = getComputedStyle(el, '::after');
    return parseFloat(style.width) >= 2 && parseFloat(style.height) > 10 && style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.animationName === 'none';
  });
  expect(await visible()).toBe(true); // también en reposo
  await page.keyboard.type('123456');
  for (const [target, key, expected, before] of [['12', '9', '1.293.456', '1.29'], ['1.2', 'Backspace', '193.456', '1'], ['193.456', '7', '1.934.567', '1.934.567']] as const) {
    const point = await between(target);
    await page.mouse.click(point.x, point.y);
    await page.keyboard.press(key);
    await expect(value(page)).toHaveText(expected);
    await expect(caret).toHaveText(before);
    expect(await visible()).toBe(true);
  }
});

test('pulsar lejos del número no toca el resultado', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.keyboard.type('2+3=');
  const box = await value(page).boundingBox();
  await page.mouse.click(box!.x + 10, box!.y + box!.height / 2);
  await page.keyboard.type('7');
  await expect(value(page)).toHaveText('7'); // empieza un número nuevo, como siempre
});

test('el signo se puede pulsar antes que el número', async ({ page }) => {
  const sign = page.getByRole('button', { name: 'Cambiar signo' });
  await sign.click();
  await expect(value(page)).toHaveText('-0');
  await page.keyboard.type('12*');
  await sign.click();
  await page.keyboard.type('3=');
  await expect(value(page)).toHaveText('36');
});

test('las flechas, Inicio y Fin mueven el cursor', async ({ page }) => {
  const caret = value(page).locator('.calc-before');
  await page.keyboard.type('1234');
  for (const [key, before] of [['ArrowLeft', '1.23'], ['ArrowLeft', '1.2'], ['ArrowRight', '1.23'], ['Home', ''], ['ArrowLeft', ''], ['End', '1.234'], ['ArrowRight', '1.234']] as const) {
    await page.keyboard.press(key);
    await expect(caret).toHaveText(before);
  }
});

test('al volver a abrir sigue la cuenta que estaba a medias, con el cursor en su sitio', async ({ page }) => {
  await page.keyboard.type('(30s+1.50');
  await page.keyboard.press('ArrowLeft');
  await page.reload();
  await expect(page.locator('[data-calculator=scientific]')).toHaveAttribute('data-mounted');
  await expect(page.locator('[data-calculator=scientific] .calc-expression')).toHaveText('( sin(30°) +');
  await expect(value(page)).toHaveText('1,50');
  await expect(value(page).locator('.calc-before')).toHaveText('1,50'.slice(0, -1));
  await page.keyboard.press('Enter');
  await expect(value(page)).toHaveText('2');
});

test('una cuenta guardada que está dañada no impide abrir', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const broken of ['{', '7', '{"value":"1","tokens":["add","add"],"mode":"waiting","repeat":null}']) {
    await page.evaluate((text) => localStorage.setItem('astra.scientific.session', text), broken);
    await page.reload();
    await expect(page.locator('[data-calculator=scientific]')).toHaveAttribute('data-mounted');
    await expect(value(page)).toHaveText('0');
    await page.keyboard.type('1+1=');
    await expect(value(page)).toHaveText('2');
  }
  expect(errors).toEqual([]);
});

test('historial y memoria siguen ahí al volver a abrir, hasta borrarlos', async ({ page, isMobile }) => {
  const root = page.locator('[data-calculator=scientific]');
  const panel = async () => isMobile && page.getByRole('button', { name: 'Historial y memoria' }).click();
  await page.keyboard.type('6*7=');
  await panel();
  await page.getByRole('button', { name: 'Guardar en memoria' }).click();
  await page.reload();
  await expect(root.locator('.calc-memory-flag')).toBeVisible();
  await panel();
  await expect(root.locator('.calc-memory output')).toHaveText('42');
  await page.getByRole('button', { name: '6 × 7 = 42' }).click();
  await expect(value(page)).toHaveText('42');
  await panel();
  await page.getByRole('button', { name: 'Borrar historial' }).click();
  await page.getByRole('button', { name: 'Borrar memoria' }).click();
  await page.reload();
  await expect(root.locator('.calc-memory-flag')).toBeHidden();
  await panel();
  await expect(root.getByText('Aquí aparecerán tus cálculos.')).toBeVisible();
});

test('un historial dañado no impide abrir', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const broken of ['{', '7', '[{"tokens":[["x"]],"value":null}]']) {
    await page.evaluate((text) => localStorage.setItem('astra.scientific.history', text), broken);
    await page.reload();
    await expect(key(page, 'Grados')).toHaveAttribute('aria-pressed', 'true'); // montada
    await page.keyboard.type('1+1=');
    await expect(value(page)).toHaveText('2');
  }
  expect(errors).toEqual([]);
});

test('el resto de la división se pulsa y se lee como %', async ({ page }) => {
  const mod = page.getByRole('button', { name: 'Resto de la división' });
  await expect(mod).toHaveAttribute('title', 'Resto de la división'); // no es un porcentaje
  await page.keyboard.type('17');
  await mod.click();
  await expect(page.locator('[data-calculator=scientific] .calc-expression')).toHaveText('17 %');
  await page.keyboard.type('5=');
  await expect(value(page)).toHaveText('2');
});

test('la memoria está en el panel lateral y la pantalla avisa si guarda algo', async ({ page, isMobile }) => {
  const root = page.locator('[data-calculator=scientific]');
  const panel = async () => isMobile && page.getByRole('button', { name: 'Historial y memoria' }).click();
  const flag = root.locator('.calc-memory-flag');
  await expect(flag).toBeHidden();
  await page.keyboard.type('1234');
  await panel();
  await expect(root.getByText('Nada guardado')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Usar memoria' })).toBeDisabled();
  for (const [name, text] of [['Guardar en memoria', 'MS'], ['Sumar a la memoria', 'M+'], ['Restar de la memoria', 'M−']] as const) {
    await expect(page.getByRole('button', { name })).toHaveText(text);
  }
  await page.getByRole('button', { name: 'Guardar en memoria' }).click();
  await expect(root.locator('.calc-memory output')).toHaveText('1.234');
  if (isMobile) await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(flag).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(value(page)).toHaveText('0');
  await panel();
  await page.getByRole('button', { name: 'Usar memoria' }).click();
  await expect(value(page)).toHaveText('1.234'); // y en móvil, el panel se cierra para verlo
  if (isMobile) await expect(root.locator('.calc-history')).toBeHidden();
});

test('la pantalla de los números es grande y ninguno se corta', async ({ page }) => {
  for (const [width, height, minimum] of [[320, 568, 44], [412, 915, 60], [740, 360, 50], [1280, 800, 68]] as const) {
    await page.setViewportSize({ width, height });
    await page.keyboard.press('Escape');
    await page.keyboard.type('42');
    expect(await value(page).evaluate((el) => parseFloat(getComputedStyle(el).fontSize)), `${width}×${height}`).toBeGreaterThanOrEqual(minimum);
    for (const digit of '12345678901234') { // una sola línea y sin recortes
      await page.keyboard.press(digit);
      expect(await value(page).evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1 && el.getClientRects().length === 1
        && new Set([...el.querySelectorAll('.calc-number > span')].filter((part) => part.textContent).flatMap((part) => [...part.getClientRects()].map((b) => Math.round(b.top)))).size === 1), `${width}×${height}`).toBe(true);
    }
  }
});

test('copia el valor y pega números con los separadores del idioma', async ({ page }) => {
  const paste = (text: string) => page.evaluate((t) => {
    const data = new DataTransfer();
    data.setData('text/plain', t);
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data }));
    const copy = new DataTransfer();
    document.dispatchEvent(new ClipboardEvent('copy', { clipboardData: copy, cancelable: true }));
    return copy.getData('text/plain');
  }, text);
  expect(await paste('1.234,5')).toBe('1234,5');
  expect(await paste('2,5e3')).toBe('2500');
  expect(await paste('hola')).toBe('2500');
  await paste('1e99999');
  await expect(page.getByRole('alert')).toHaveText('El resultado es demasiado grande');
});

for (const [width, height] of [[320, 568], [360, 640], [412, 915], [740, 360], [768, 1024], [1280, 800]] as const) {
  test(`cabe sin desbordar en ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.keyboard.type('0-1/3='); // el resultado más ancho: signo, coma y 20 cifras
    for (const toggle of ['2ª función: inversas y variantes', 'Funciones hiperbólicas']) {
      await key(page, toggle).click();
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
        if (shown.scrollHeight > shown.clientHeight + 1 || shown.scrollWidth > shown.clientWidth + 1) out.push('valor recortado');
        return out;
      }, root);
      expect(problems).toEqual([]);
    }
  });
}

test('montar y desmontar no deja suscripciones, y pulsar cuesta menos de un fotograma', async ({ page }) => {
  const { left, slowest } = await page.evaluate(async (selector) => {
    const { default: mount } = await import(/* @vite-ignore */ '/src/calculators/scientific/client.ts' as string);
    const listeners = new Set();
    const subscribe = (listener: () => void) => (listeners.add(listener), () => listeners.delete(listener));
    const services = { storage: { get: () => null, set() {} }, i18n: { lang: 'es', t: (k: string) => ({ thousands: '.', point: ',' })[k] ?? k, subscribe } };
    const el = document.querySelector<HTMLElement>(selector)!;
    for (let i = 0; i < 20; i++) mount(el, services)();
    let worst = 0;
    for (const id of ['digit:7', 'op:sin', 'op:exp', 'op:ln', 'op:atan', 'op:sqrt', 'digit:7']) {
      const button = el.querySelector<HTMLElement>(`[data-do="${id}"]`)!;
      button.click(); // calienta
      const times = Array.from({ length: 9 }, () => {
        const t = performance.now();
        button.click();
        void document.body.offsetHeight;
        return performance.now() - t;
      });
      // La mediana mide la tecla; el máximo mediría una pausa cualquiera de la máquina.
      worst = Math.max(worst, times.sort((a, b) => a - b)[4]!);
    }
    return { left: listeners.size, slowest: worst };
  }, root);
  expect(left).toBe(0);
  expect(slowest).toBeLessThan(16 * SLACK);
});
