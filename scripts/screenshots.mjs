// pnpm screenshots — rehace las imágenes del README en docs/screenshots. Requiere Chrome e ImageMagick (GIF).
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const out = 'docs/screenshots';
const url = 'http://astra.test'; // ficticia: las respuestas salen de dist/, sin servidor
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.mjs': 'text/javascript' };
mkdirSync(out, { recursive: true });
execFileSync('pnpm', ['build'], { stdio: 'ignore' });
const frames = mkdtempSync(join(tmpdir(), 'astra-shots-'));

async function open(browser, id, { width, height, theme = 'dark', scale = 2 }) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, locale: 'en-US', deviceScaleFactor: scale });
  const page = await context.newPage();
  await page.route(`${url}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    const file = join('dist', pathname === '/' ? 'index.html' : pathname);
    return route.fulfill({ path: file, ...(mime[extname(file)] && { contentType: mime[extname(file)] }) });
  });
  await page.goto(`${url}/#${id}`);
  await page.locator(`[data-calculator="${id}"][data-mounted]`).waitFor();
  const press = (action) => page.locator(`[data-calculator="${id}"] [data-do="${action}"]:visible`).click();
  return { page, press, type: (keys) => page.keyboard.type(keys), shot: async (name, stay = false) => {
    if (!stay) await page.mouse.move(0, 0);
    await page.screenshot({ path: name.startsWith('/') ? name : join(out, `${name}.png`) });
  } };
}

const phone = { width: 390, height: 820 };
const desktop = { width: 1100, height: 720, scale: 1.5 };
const browser = await chromium.launch({ channel: 'chrome' });
try {
  {
    // Portada: máscaras y desplazamientos en hexadecimal, con su historial.
    const { type, press, shot } = await open(browser, 'programmer', { ...desktop, height: 780 });
    await press('base:16');
    await type('1<1F=');
    await type('12345678^FFFFFFFF=');
    await type('9A3C5E70>10=');
    await type('(FF12345A&FFFF)|C0000000=');
    await type('7A5B3C1D&FF00FF00');
    await shot('programmer-desktop');
  }
  {
    // Escritura: la misma suma en la hoja, delante de la cámara y en una nota.
    const { strokes } = JSON.parse(readFileSync('src/calculators/handwriting/tests/real.json', 'utf8'))[2];
    const { page, press, shot } = await open(browser, 'handwriting', phone);
    await page.evaluate((drawn) => localStorage.setItem('astra.handwriting.page', JSON.stringify({ strokes: drawn, fixes: [] })), strokes);
    await page.reload();
    const read = () => page.locator('.ink-formula .math-fraction').waitFor({ timeout: 60_000 });
    await page.locator('.ink[data-reader=image]').waitFor({ timeout: 60_000 });
    await read();
    for (const action of ['zooming', 'zoom:fit', 'zooming']) await press(action); // entera a la vista
    await page.waitForTimeout(400);
    await shot('handwriting-page');
    await press('panel:menu');
    await press('clear');
    await page.evaluate((drawn) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 1200, height: 1500 }), pen = canvas.getContext('2d');
      const light = pen.createLinearGradient(0, 0, 1200, 1500);
      light.addColorStop(0, '#efeadd');
      light.addColorStop(1, '#a8a398');
      const xs = drawn.flatMap((stroke) => stroke.filter((_, i) => i % 2 === 0)), ys = drawn.flatMap((stroke) => stroke.filter((_, i) => i % 2)), scale = 900 / (Math.max(...xs) - Math.min(...xs));
      const paint = () => {
        pen.setTransform(1, 0, 0, 1, 0, 0);
        pen.fillStyle = light;
        pen.fillRect(0, 0, 1200, 1500);
        Object.assign(pen, { strokeStyle: 'rgb(95 125 175 / 0.35)', lineWidth: 2, lineCap: 'round', lineJoin: 'round' });
        pen.beginPath();
        for (let at = 30; at < 1500; at += 60) { pen.moveTo(at, 0); pen.lineTo(at, 1500); pen.moveTo(0, at); pen.lineTo(1200, at); }
        pen.stroke();
        pen.setTransform(1, 0.02, -0.02, 1, 150 - Math.min(...xs) * scale, 565 - Math.min(...ys) * scale);
        Object.assign(pen, { strokeStyle: '#26315f', lineWidth: 8 });
        for (const stroke of drawn) {
          pen.beginPath();
          for (let i = 0; i < stroke.length; i += 2) pen.lineTo(stroke[i] * scale, stroke[i + 1] * scale);
          pen.stroke();
        }
      };
      setInterval(paint, 40);
      paint();
      Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => canvas.captureStream(25) } });
    }, strokes);
    await press('camera');
    const focus = page.locator('.ink-focus');
    await focus.focus();
    for (let i = 0; i < 8; i++) await page.keyboard.press('Shift+ArrowDown');
    await page.waitForTimeout(3000); // hasta que se lee con el recuadro ya en su sitio
    await read();
    await focus.blur();
    await shot('handwriting-camera');
    await press('save');
    await page.locator('.toast .text-button:visible').click();
    await page.keyboard.type('Sum of the first n numbers');
    await page.waitForTimeout(600);
    await shot('handwriting-note');
    await page.context().close();
  }
  {
    // Escritura, con lo que se puede hacer en el papel. Los trazos son de una persona; lo demás, figuras de la app.
    const real = JSON.parse(readFileSync('src/calculators/handwriting/tests/real.json', 'utf8'));
    const fit = (strokes, x, y, width) => {
      const xs = strokes.flatMap((stroke) => stroke.filter((_, i) => i % 2 === 0)), ys = strokes.flatMap((stroke) => stroke.filter((_, i) => i % 2)), left = Math.min(...xs), top = Math.min(...ys), scale = width / (Math.max(...xs) - left);
      return strokes.map((stroke) => stroke.map((value, i) => (i % 2 ? (value - top) * scale + y : (value - left) * scale + x)));
    };
    const plane = (x, y, width, height) => ({ kind: 'plane', x, y, width, height, size: 3, across: 5, up: 4, names: ['x', 'y'], grid: true, numbers: true, positive: false });
    const vector = ({ x, y, width, height }, [u, v], name) => ({ kind: 'vector', x: x + width / 2, y: y + height / 2, width: (u * width) / 10, height: (-v * height) / 8, size: 3.5, name, parts: true });
    const triangle = (points, marks) => ({ kind: 'triangle', points, size: 3, marks, letters: ['α', 'β', 'γ'] });
    const note = (x, y, text, size = 20) => ({ kind: 'text', x, y, width: text.length * size * 0.55, height: size * 1.3, size, text });
    const scene = async (view, { strokes, figures = [], ...settings }) => {
      const app = await open(browser, 'handwriting', view);
      await app.page.evaluate((kept) => { for (const [key, value] of Object.entries(kept)) localStorage.setItem(`astra.handwriting.${key}`, JSON.stringify(value)); }, { page: { strokes, nibs: strokes.map(() => [4]), figures }, view: { x: 0, y: 0, zoom: 1 }, ...settings });
      // La página, al irse, guarda por dónde iba: se le quita la oportunidad.
      await app.page.evaluate(() => { document.addEventListener('visibilitychange', (event) => event.stopImmediatePropagation(), true); });
      await app.page.reload();
      await app.page.locator('.ink[data-reader=image]').waitFor({ timeout: 60_000 });
      await app.page.locator('.ink-formula .math-text').first().waitFor({ state: 'attached', timeout: 60_000 }); // puede estar recogida
      await app.page.waitForTimeout(2500); // hasta que se leen todas
      return app;
    };
    const click = async (page, x, y) => { const box = await page.locator('.ink-canvas').boundingBox(); await page.mouse.click(box.x + x, box.y + y); };
    const lined = { kind: 'lines', gap: 40, notebook: true, magnet: true };
    {
      const axes = plane(640, 60, 360, 288);
      const { page, shot } = await scene({ ...desktop, theme: 'light' }, {
        strokes: [...fit(real[2].strokes, 60, 70, 300), ...fit(real[0].strokes, 420, 330, 130)], paper: { kind: 'squares', gap: 32, notebook: false, magnet: true }, folded: true, tool: 'hand',
        figures: [axes, vector(axes, [3, 3], 'u'), vector(axes, [-4, 1], 'v'), triangle([680, 400, 900, 560, 680, 560], 'degrees'), note(730, 572, 'right triangle'), { kind: 'box', x: 40, y: 45, width: 345, height: 245, size: 3 }, { kind: 'arrow', x: 395, y: 150, width: 90, height: 40, size: 3 }, note(420, 200, 'sum of the first n', 18)],
      });
      await page.locator('.ink-tag button').first().click();
      await page.locator('.ink-peek').waitFor();
      await shot('handwriting-desktop');
    }
    {
      const { page, shot } = await scene(phone, { strokes: [...fit(real[2].strokes, 40, 60, 260), ...fit(real[0].strokes, 60, 430, 120)], paper: lined, folded: true });
      await page.locator('.ink-tag button').first().click();
      await page.locator('.ink-peek').waitFor();
      await shot('handwriting-preview');
    }
    {
      const axes = plane(40, 40, 300, 240);
      const { page, press, shot } = await scene(phone, { strokes: fit(real[0].strokes, 235, 325, 90), figures: [axes, vector(axes, [3, 3], 'u'), vector(axes, [-4, 2], 'v'), triangle([45, 320, 190, 420, 45, 420], 'degrees')], folded: true });
      await press('tool:select');
      await click(page, 145, 280 - 30); // un eje
      await click(page, 190, 270);
      await shot('handwriting-geometry');
    }
    {
      const { page, press, shot } = await scene({ ...phone, theme: 'light' }, { strokes: fit(real[2].strokes, 50, 90, 260), folded: true });
      await press('tool:select');
      await click(page, 53, 92 + 30);
      await page.locator('.ink-picked').waitFor();
      await shot('handwriting-resize');
    }
  }
  for (const [name, view] of [['graphing-desktop', { ...desktop, theme: 'light' }], ['graphing-phone', phone]]) {
    const { page, press, shot } = await open(browser, 'graphing', view);
    const rows = ['a x^3 - 3x', 'a = 1', 'x² + y² = 9', '2 cos(x)', 'A = (4, 3)'];
    for (const [i, text] of rows.entries()) {
      if (i > 0) await press('add');
      await page.locator('.graph-text').nth(i).fill(text);
    }
    await page.locator('.graph-text').nth(rows.length - 1).blur();
    if (name === 'graphing-phone') await press('list');
    const { x, y, width, height } = await page.locator('.graph-plot').boundingBox();
    await press('zoom:in'); // de 20 a 30 píxeles por unidad
    await page.mouse.click(x + width / 2 - 30, y + height / 2 - 60); // elige la cúbica por su máximo, en (−1, 2)
    await page.mouse.click(x + width / 2 - 30, y + height / 2 - 60);
    await page.locator('.graph-reading').waitFor();
    await shot(name, true); // al salir el ratón, la lectura se quita
  }
  for (const theme of ['dark', 'light']) {
    const { type, shot } = await open(browser, 'scientific', { ...desktop, theme });
    await type('0.1+0.2=');
    await type('2^10=');
    await type('5+30s*2=');
    await type('(1234*3)-2468=');
    await type('12+2@');
    await shot(`scientific-desktop-${theme}`);
  }
  {
    const { press, shot } = await open(browser, 'scientific', { ...phone, theme: 'light' });
    await press('op:pi');
    await press('do:second');
    await press('do:hyperbolic');
    await shot('scientific-variants');
  }
  {
    const { type, press, shot } = await open(browser, 'programmer', phone);
    await press('base:16');
    await type('FF12345A&FFFF');
    await shot('programmer-keypad');
  }
  {
    const { type, press, shot } = await open(browser, 'programmer', { ...phone, theme: 'light' });
    await press('width:32');
    await type('305419896&');
    await press('tab:bits');
    await press('do:clearEntry');
    for (const bit of [0, 1, 2, 3, 12, 13, 14, 15, 28]) await press(`bit:${bit}`);
    await shot('programmer-bits');
  }
  {
    const { type, press, shot } = await open(browser, 'programmer', phone);
    await press('width:8');
    await type('200');
    await shot('programmer-range');
  }
  {
    // Animación: calcular, corregir una cifra en medio con el cursor y volver a calcular.
    const { page, type, press, shot } = await open(browser, 'scientific', { width: 360, height: 640, scale: 1 });
    let n = 0;
    const delays = [];
    const frame = async (delay) => {
      await shot(join(frames, `${String(n++).padStart(3, '0')}.png`));
      delays.push(delay);
    };
    await frame(60);
    for (const key of '1250') { await type(key); await frame(22); }
    await type('*'); await frame(40);
    for (const key of '30') { await type(key); await frame(22); }
    await press('op:sin'); await frame(110);
    await type('='); await frame(130);
    for (let i = 0; i < 2; i++) { await page.keyboard.press('ArrowLeft'); await frame(35); }
    await page.keyboard.press('Backspace'); await frame(60);
    await type('9'); await frame(70);
    await type('@'); await frame(200);
    const input = delays.flatMap((delay, i) => ['-delay', String(delay), join(frames, `${String(i).padStart(3, '0')}.png`)]);
    execFileSync('convert', [...input, '-loop', '0', '-layers', 'OptimizeTransparency', '-colors', '128', join(out, 'demo.gif')]);
  }
} finally {
  await browser.close();
  rmSync(frames, { recursive: true, force: true });
}
