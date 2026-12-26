import { expect, test, type Page } from '@playwright/test';

const SLACK = process.env['CI'] ? 3 : 1; // las máquinas de GitHub son compartidas y más lentas

const value = (page: Page) => page.locator('[data-calculator=programmer] .calc-value');
const row = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}`) });

test.beforeEach(async ({ page }) => {
  await page.goto('/#programmer');
  await expect(row(page, 'DEC')).toHaveAttribute('aria-pressed', 'true'); // montada
});

test('calcula pulsando teclas y muestra las cuatro bases', async ({ page }) => {
  await row(page, 'HEX').click();
  for (const key of ['F', 'F', '1', '2', '3', '4', '5', 'A']) await page.getByRole('button', { name: key, exact: true }).click();
  await expect(value(page)).toHaveText('FF12 345A');
  await expect(row(page, 'DEC')).toContainText('4.279.383.130');
  await expect(row(page, 'OCT')).toContainText('37 704 432 132');
  await expect(row(page, 'BIN')).toContainText('1111 1111 0001 0010 0011 0100 0101 1010');
});

test('se maneja entera con el teclado físico', async ({ page }) => {
  await page.keyboard.type('(2+3)*4');
  await page.keyboard.press('Enter');
  await expect(value(page)).toHaveText('20');
  await page.keyboard.type('<4');
  await page.keyboard.press('Enter');
  await expect(value(page)).toHaveText('320');
  await page.keyboard.press('Escape');
  await expect(value(page)).toHaveText('0');
});

test('Enter calcula aunque antes se haya pulsado una tecla con el ratón', async ({ page }) => {
  await page.getByRole('button', { name: '7', exact: true }).click();
  await page.getByRole('button', { name: 'Sumar', exact: true }).click();
  await page.getByRole('button', { name: '5', exact: true }).click();
  await page.keyboard.press('Enter');
  await expect(value(page)).toHaveText('12');
});

test('deshabilita los dígitos que no existen en la base', async ({ page }) => {
  await row(page, 'OCT').click();
  await expect(page.getByRole('button', { name: '8', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: '7', exact: true })).toBeEnabled();
});

test('el panel de bits edita el valor y respeta el ancho', async ({ page }) => {
  await page.getByRole('button', { name: 'BYTE, 8 bits' }).click();
  await page.getByRole('button', { name: 'Bits', exact: true }).click();
  await page.getByRole('button', { name: 'Bit 7', exact: true }).click();
  await expect(value(page)).toHaveText('-128');
  await expect(page.locator('[data-calculator=programmer] .prog-bits button:visible')).toHaveCount(8); // los que no existen no se muestran
});

test('sin signo, BYTE admite 255; con signo los mismos bits son -1', async ({ page }) => {
  const signed = page.getByRole('button', { name: 'Decimal con signo' });
  const unsigned = page.getByRole('button', { name: 'Decimal sin signo' });
  await page.getByRole('button', { name: 'BYTE, 8 bits' }).click();
  await expect(signed).toHaveAttribute('aria-pressed', 'true');
  await unsigned.click();
  await expect(signed).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.type('255');
  await expect(value(page)).toHaveText('255');
  await signed.click();
  await expect(value(page)).toHaveText('-1');
  await unsigned.click();
  await page.reload();
  await expect(unsigned).toHaveAttribute('aria-pressed', 'true'); // se recuerda
});

test('el selector de signo enseña las dos opciones y destaca del fondo', async ({ page }) => {
  for (const name of ['Con signo', 'Sin signo']) await expect(page.getByText(name, { exact: true })).toBeVisible();
  const [selector, sizes] = await page.evaluate(() => ['sign', 'width'].map((name) => {
    const group = document.querySelector(`[data-do^="${name}:"]`)!.parentElement!;
    return { background: getComputedStyle(group).backgroundColor, page: getComputedStyle(document.body).backgroundColor };
  }));
  expect(selector!.background).not.toBe(selector!.page);
  expect(selector).toEqual(sizes); // mismo aspecto que el selector de tamaño
});

for (const [size, unsigned, signed] of [
  ['BYTE, 8 bits', '255', '127'],
  ['WORD, 16 bits', '65535', '32767'],
  ['DWORD, 32 bits', '4294967295', '2147483647'],
  ['QWORD, 64 bits', '18446744073709551615', '9223372036854775807'],
] as const) {
  test(`${size}: los dos máximos se escriben en pantalla`, async ({ page }) => {
    const grouped = (n: string) => n.replace(/\B(?=(\d{3})+$)/g, '.');
    await page.getByRole('button', { name: size, exact: true }).click();
    await page.keyboard.type(signed);
    await expect(value(page)).toHaveText(grouped(signed));
    await page.getByRole('button', { name: 'Decimal sin signo' }).click();
    await page.keyboard.press('Escape');
    await page.keyboard.type(unsigned);
    await expect(value(page)).toHaveText(grouped(unsigned));
    await page.getByRole('button', { name: 'Decimal con signo' }).click();
    await expect(value(page)).toHaveText('-1');
  });
}

test('avisa cuando un número no cabe, sin perder lo escrito ni mover nada', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.getByRole('button', { name: 'WORD, 16 bits', exact: true }).click();
  await page.keyboard.type('3276');
  const before = await value(page).boundingBox();
  await page.keyboard.type('8');
  const notice = page.getByRole('status').filter({ hasText: 'WORD con signo: de −32.768 a 32.767' });
  await expect(notice).toBeVisible();
  expect(await notice.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true); // se lee entero
  expect(await value(page).boundingBox()).toEqual(before);
  await expect(value(page)).toHaveText('3.276');
  await page.keyboard.type('7');
  await expect(notice).toBeHidden();
  await expect(value(page)).toHaveText('32.767');
});

test('explica el error y se recupera', async ({ page }) => {
  await page.keyboard.type('5/0=');
  await expect(page.getByRole('alert')).toHaveText('No se puede dividir por cero');
  await page.keyboard.type('8');
  await expect(page.getByRole('alert')).toBeHidden();
  await expect(value(page)).toHaveText('8');
});

test('el historial recupera un resultado', async ({ page, isMobile }) => {
  await page.keyboard.type('6*7=');
  await page.keyboard.press('Escape');
  if (isMobile) await page.getByRole('button', { name: 'Historial y memoria' }).click();
  await page.getByRole('button', { name: '6 × 7 = 42' }).click();
  await expect(value(page)).toHaveText('42');
  if (isMobile) await expect(page.locator('#programmer-history')).toBeHidden();
});

test('recuerda base y ancho al volver a abrir', async ({ page }) => {
  await row(page, 'HEX').click();
  await page.getByRole('button', { name: 'WORD, 16 bits', exact: true }).click();
  await page.reload();
  await expect(row(page, 'HEX')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'WORD, 16 bits', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('recuerda si se estaba en Teclado o en Bits', async ({ page }) => {
  const bits = page.getByRole('button', { name: 'Bits', exact: true });
  await bits.click();
  await page.reload();
  await expect(bits).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Bit 0', exact: true })).toBeVisible();
  await page.evaluate(() => localStorage.setItem('astra.programmer.tab', '"nada"')); // dato dañado
  await page.reload();
  await expect(page.getByRole('button', { name: '7', exact: true })).toBeVisible();
});

test('en inglés no queda ningún texto en español', async ({ page }) => {
  const texts = () => page.evaluate(() => [...document.querySelectorAll('[data-calculator=programmer] *, #nav > p')].flatMap((el) => [
    el.getAttribute('aria-label'), el.getAttribute('title'),
    ...[...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent),
  ]).map((text) => text?.trim()).filter((text): text is string => !!text));
  const spanish = new Set(await texts());
  await page.getByRole('button', { name: /^Idioma:/ }).click();
  await expect(page.getByRole('heading', { name: 'Programmer' })).toBeVisible();
  const same = [...new Set(await texts())].filter((text) => spanish.has(text));
  // Lo único común son símbolos, siglas y nombres propios.
  expect(same.filter((text) => /[a-záéíóúñ]{3}/i.test(text)).sort()).toEqual([
    'And', 'Astra Calculator', 'Auto', 'BIN', 'BYTE', 'BYTE, 8 bits', 'Bits', 'DEC', 'DWORD', 'DWORD, 32 bits', 'HEX', 'Lsh', 'Nand', 'Nor',
    'Not', 'OCT', 'QWORD', 'QWORD, 64 bits', 'RcL', 'RcR', 'RoL', 'RoR', 'Rsh', 'WORD', 'WORD, 16 bits', 'Xor',
    ...Array.from({ length: 64 }, (_, i) => `Bit ${i}`),
  ].sort());
});

test('todo botón con icono tiene tooltip, y cambia con el idioma', async ({ page }) => {
  const tooltips = () => page.locator('[data-calculator=programmer] button:has(svg)').evaluateAll((all) =>
    all.map((el) => ({ name: el.getAttribute('aria-label'), tooltip: el.getAttribute('title') })));
  const spanish = await tooltips();
  expect(spanish.filter(({ tooltip }) => !tooltip)).toEqual([]);
  expect(spanish.map(({ tooltip }) => tooltip)).toEqual(expect.arrayContaining(['Historial y memoria', 'Borrar historial', 'Cerrar', 'Y lógico', 'Usar memoria']));
  await page.getByRole('button', { name: /^Idioma:/ }).click();
  await expect(page.getByRole('heading', { name: 'Programmer' })).toBeVisible();
  const english = await tooltips();
  expect(english.map(({ tooltip }) => tooltip)).toEqual(expect.arrayContaining(['History and memory', 'Clear history', 'Close', 'Logical AND', 'Recall memory']));
  expect(english.filter(({ tooltip }, i) => tooltip === spanish[i]!.tooltip && tooltip !== 'Bits')).toEqual([]);
});

test('cambiar de idioma conserva la cuenta en curso', async ({ page }) => {
  await page.keyboard.type('1000+234');
  await page.getByRole('button', { name: /^Idioma:/ }).click();
  await expect(page.locator('[data-calculator=programmer] .calc-expression')).toHaveText('1,000 +');
  await page.keyboard.press('Enter');
  await expect(value(page)).toHaveText('1,234');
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
  await row(page, 'HEX').click();
  await page.keyboard.type('(F0+A5'); // en otra base y con un paréntesis abierto
  await page.keyboard.press('ArrowLeft');
  await page.reload();
  await expect(page.locator('[data-calculator=programmer]')).toHaveAttribute('data-mounted');
  await expect(page.locator('[data-calculator=programmer] .calc-expression')).toHaveText('( F0 +');
  await expect(value(page)).toHaveText('A5');
  await expect(value(page).locator('.calc-before')).toHaveText('A5'.slice(0, -1));
  await page.keyboard.press('Enter');
  await expect(value(page)).toHaveText('195');
});

test('una cuenta guardada que está dañada no impide abrir', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const broken of ['{', '7', '{"value":"1","tokens":["add","add"],"mode":"waiting","repeat":null}']) {
    await page.evaluate((text) => localStorage.setItem('astra.programmer.session', text), broken);
    await page.reload();
    await expect(page.locator('[data-calculator=programmer]')).toHaveAttribute('data-mounted');
    await expect(value(page)).toHaveText('0');
    await page.keyboard.type('1+1=');
    await expect(value(page)).toHaveText('2');
  }
  expect(errors).toEqual([]);
});

test('historial y memoria siguen ahí al volver a abrir, hasta borrarlos', async ({ page, isMobile }) => {
  const root = page.locator('[data-calculator=programmer]');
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
    await page.evaluate((text) => localStorage.setItem('astra.programmer.history', text), broken);
    await page.reload();
    await expect(row(page, 'DEC')).toHaveAttribute('aria-pressed', 'true'); // montada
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
  await expect(page.locator('[data-calculator=programmer] .calc-expression')).toHaveText('17 %');
  await page.keyboard.type('5=');
  await expect(value(page)).toHaveText('2');
});

test('la memoria está en el panel lateral y la pantalla avisa si guarda algo', async ({ page, isMobile }) => {
  const root = page.locator('[data-calculator=programmer]');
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

test('copia el valor y pega números', async ({ page }) => {
  const result = await page.evaluate(() => {
    const paste = new DataTransfer();
    paste.setData('text/plain', '1.234');
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: paste }));
    const copy = new DataTransfer();
    document.dispatchEvent(new ClipboardEvent('copy', { clipboardData: copy, cancelable: true }));
    return copy.getData('text/plain');
  });
  expect(result).toBe('1234');
});

test('las tarjetas de bits y el historial usan la esquina común', async ({ page }) => {
  await page.keyboard.type('1+1=');
  const radii = await page.evaluate(() => ['.prog-nibble', '.calc-history-list button', '.key'].map((selector) =>
    getComputedStyle(document.querySelector(`[data-calculator=programmer] ${selector}`)!).borderTopLeftRadius));
  expect(new Set(radii).size).toBe(1);
});

test('en Bits se opera con compuertas y se ponen todos a cero sin volver al teclado', async ({ page }) => {
  await page.getByRole('button', { name: 'BYTE, 8 bits' }).click();
  await page.getByRole('button', { name: 'Bits', exact: true }).click();
  const bit = (n: number) => page.getByRole('button', { name: `Bit ${n}`, exact: true });
  const zero = page.getByRole('button', { name: 'Poner todos los bits a 0' });
  for (const n of [0, 2, 3]) await bit(n).click(); // 1101
  await page.getByRole('button', { name: 'Y lógico', exact: true }).click();
  await zero.click();
  await expect(value(page)).toHaveText('0');
  await expect(page.locator('[data-calculator=programmer] .calc-expression')).toHaveText('13 And'); // la cuenta sigue
  for (const n of [1, 2, 3]) await bit(n).click(); // 1110
  await page.getByRole('button', { name: 'Calcular' }).click();
  await expect(value(page)).toHaveText('12');
  await expect(bit(2)).toHaveAttribute('aria-pressed', 'true');
  await expect(bit(1)).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Negación de bits' }).click();
  await expect(value(page)).toHaveText('-13');
  await page.getByRole('button', { name: 'Borrar todo' }).click();
  await expect(value(page)).toHaveText('0');
});

test('con la letra del sistema ampliada, el número sigue en su sitio', async ({ page }) => {
  // Android agranda el texto sin cambiar el tamaño que ve la página: se imita ensanchando las cifras.
  await page.addStyleTag({ content: '.calc-number { letter-spacing: 0.3em; }' });
  const overflow = () => page.evaluate(() => {
    const root = document.querySelector('[data-calculator=programmer]')!;
    const box = root.querySelector('.calc-value')!.getBoundingClientRect();
    const parts = [...root.querySelectorAll('.calc-number > span')].filter((part) => part.textContent).flatMap((part) => [...part.getClientRects()]);
    return {
      lines: new Set(parts.map(({ top }) => Math.round(top))).size,
      out: Math.max(0, ...parts.flatMap(({ left, top, bottom }) => [box.left - left, box.top - top, bottom - box.bottom])),
    };
  });
  for (const [width, height] of [[320, 568], [360, 780], [412, 915]] as const) {
    await page.setViewportSize({ width, height });
    await row(page, 'BIN').click();
    await page.keyboard.press('Escape');
    for (const digit of '10100110') await page.keyboard.press(digit);
    await expect(value(page)).toHaveText('1010 0110'); // el caso de la captura
    expect(await overflow(), `${width}×${height}`).toEqual({ lines: 1, out: 0 });
    await row(page, 'DEC').click();
    await page.keyboard.press('Escape');
    await page.keyboard.type('9223372036854775807');
    expect(await overflow(), `${width}×${height}, 19 cifras`).toEqual({ lines: 1, out: 0 });
    await row(page, 'BIN').click(); // 63 unos: en dos líneas, pero dentro
    expect((await overflow()).out, `${width}×${height}, 64 bits`).toBeLessThanOrEqual(1);
  }
});

test('el selector de signo no tapa el número más largo', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.keyboard.type('0-1=');
  const gap = await page.evaluate(() => {
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('[data-calculator=programmer] [data-text=hex]')!);
    return document.querySelector('.prog-sign')!.getBoundingClientRect().left - range.getBoundingClientRect().right;
  });
  expect(gap).toBeGreaterThanOrEqual(4);
});

test('el modo muestra un icono grande con su nombre debajo', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  for (const name of ['Teclado', 'Bits']) {
    const tab = page.getByRole('button', { name, exact: true });
    const [icon, caption] = [await tab.locator('path').boundingBox(), await tab.getByText(name).boundingBox()];
    expect(icon!.height, name).toBeGreaterThanOrEqual(16); // el trazo, no su caja
    expect(caption!.y).toBeGreaterThanOrEqual(icon!.y + icon!.height);
  }
});

test('las compuertas van arriba, los movimientos de bits abajo, y todas con su nombre', async ({ page }) => {
  const rows = await page.locator('[data-calculator=programmer] .calc-tray').evaluate((tray) => {
    const byTop = new Map<number, string[]>();
    for (const key of tray.querySelectorAll('button')) {
      const top = Math.round(key.getBoundingClientRect().top);
      const icon = key.querySelector('svg')!.getBoundingClientRect();
      const name = key.querySelector('small')!;
      if (name.getBoundingClientRect().top < icon.bottom - 1) throw new Error(`${name.textContent} no está bajo su icono`);
      byTop.set(top, [...(byTop.get(top) ?? []), name.textContent!]);
    }
    return [...byTop.entries()].sort(([a], [b]) => a - b).map(([, names]) => names);
  });
  expect(rows).toEqual([
    ['And', 'Or', 'Xor', 'Not', 'Nand', 'Nor'],
    ['Lsh', 'Rsh', 'RoL', 'RoR', 'RcL', 'RcR'],
  ]);
});

for (const [width, height, minimum] of [[360, 640, 18], [412, 915, 24], [629, 900, 28]] as const) {
  test(`el panel de bits se lee bien en ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.getByRole('button', { name: 'Bits', exact: true }).click();
    for (const size of ['QWORD, 64 bits', 'BYTE, 8 bits']) {
      await page.getByRole('button', { name: size }).click();
      const bit = page.getByRole('button', { name: 'Bit 0', exact: true });
      const [digit, index, gap] = await bit.evaluate((el) => {
        const [span, small] = [el.querySelector('span')!, el.querySelector('small')!];
        return [parseFloat(getComputedStyle(span).fontSize), small.textContent, small.getBoundingClientRect().top - span.getBoundingClientRect().bottom];
      });
      expect(digit).toBeGreaterThanOrEqual(minimum);
      expect(index).toBe('0');
      expect(gap).toBeLessThanOrEqual(4); // el índice, pegado a su bit
    }
  });
}

test('el tamaño muestra los bits y, debajo, el nombre de la palabra', async ({ page }) => {
  const widths = page.locator('[data-do^="width:"]');
  await expect(widths).toHaveText([/^64\s*QWORD$/, /^32\s*DWORD$/, /^16\s*WORD$/, /^8\s*BYTE$/]);
  const [number, name] = await widths.first().locator('span, small').evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON()));
  expect(name.top).toBeGreaterThanOrEqual(number.bottom - 1);
  expect(name.height).toBeLessThan(number.height);
});

for (const [width, height, minimum] of [[320, 568, 20], [412, 915, 36], [640, 1000, 36]] as const) {
  test(`los símbolos del teclado se ven bien en ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const name of ['Dividir', 'Multiplicar', 'Restar', 'Sumar', 'Cambiar signo', 'Calcular']) {
      const box = await page.getByRole('button', { name, exact: true }).locator('svg').boundingBox();
      expect(box!.height, name).toBeGreaterThanOrEqual(minimum);
    }
  });
}

// El peor caso visual: 64 bits a 1 en cada tamaño soportado.
for (const [width, height] of [[320, 568], [360, 640], [412, 915], [740, 360], [768, 1024], [1280, 800]] as const) {
  test(`cabe sin desbordar en ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.keyboard.type('0-1=');
    await row(page, 'BIN').click();
    for (const tab of ['Teclado', 'Bits']) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      const problems = await page.evaluate(() => {
        const out: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>('[data-calculator=programmer] button')) {
          const r = el.getBoundingClientRect();
          if (r.width === 0) continue; // oculto
          const name = el.getAttribute('aria-label') ?? el.textContent;
          if (r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5 || r.left < -0.5) out.push(`${name} fuera`);
          if (r.width < 24 || r.height < 24) out.push(`${name} mide ${r.width.toFixed()}×${r.height.toFixed()}`);
          const small = el.querySelector('small')?.getBoundingClientRect();
          if (small?.height && (small.bottom > r.bottom + 0.5 || small.top < r.top)) out.push(`${name} corta su nombre`);
          if (el.scrollWidth > el.clientWidth + 1) out.push(`${name} recorta su texto`);
        }
        const shown = document.querySelector<HTMLElement>('[data-calculator=programmer] .calc-value')!;
        if (shown.scrollHeight > shown.clientHeight + 1) out.push('valor recortado');
        return out;
      });
      expect(problems).toEqual([]);
    }
  });
}

test('montar y desmontar no deja listeners ni nodos', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const measure = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    const { metrics } = await cdp.send('Performance.getMetrics');
    const get = (name: string) => metrics.find((m) => m.name === name)!.value;
    return { listeners: get('JSEventListeners'), nodes: get('Nodes'), heap: get('JSHeapUsedSize') };
  };
  const cycle = (times: number) => page.evaluate(async (n) => {
    const { default: mount } = await import(/* @vite-ignore */ '/src/calculators/programmer/client.ts' as string);
    const root = document.querySelector<HTMLElement>('[data-calculator=programmer]')!;
    const listeners = new Set();
    const subscribe = (listener: () => void) => (listeners.add(listener), () => listeners.delete(listener));
    const services = { storage: { get: () => null, set() {} }, i18n: { lang: 'es', t: (key: string) => key, subscribe } };
    for (let i = 0; i < n; i++) mount(root, services)();
    if (listeners.size) throw new Error('quedan suscripciones al idioma');
  }, times);
  await cycle(20);
  const before = await measure();
  await cycle(200);
  const after = await measure();
  expect(after.listeners).toBe(before.listeners);
  expect(after.nodes - before.nodes).toBeLessThan(50);
  expect(after.heap - before.heap).toBeLessThan(1_000_000);
});

test('cada pulsación se procesa muy por debajo de un fotograma', async ({ page }) => {
  const p95 = await page.evaluate(() => {
    const key = document.querySelector<HTMLElement>('[data-calculator=programmer] [data-do="digit:1"]')!;
    const clear = document.querySelector<HTMLElement>('[data-calculator=programmer] [data-do="do:clear"]')!;
    const times: number[] = [];
    for (let i = 0; i < 300; i++) {
      if (i % 15 === 0) clear.click();
      const t = performance.now();
      key.click();
      void document.body.offsetHeight; // incluye el recálculo de estilos y layout
      times.push(performance.now() - t);
    }
    return times.sort((a, b) => a - b)[285]!;
  });
  expect(p95).toBeLessThan(8 * SLACK);
});
