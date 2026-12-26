// pnpm screenshots — rehace las imágenes del README en docs/screenshots. Requiere Chrome e ImageMagick (GIF).
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const out = 'docs/screenshots';
const url = 'http://astra.test'; // ficticia: las respuestas salen de dist/, sin servidor
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
mkdirSync(out, { recursive: true });
execFileSync('pnpm', ['build'], { stdio: 'ignore' });
const frames = mkdtempSync(join(tmpdir(), 'astra-shots-'));

async function open(browser, id, { width, height, theme = 'dark', scale = 2 }) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, locale: 'en-US', deviceScaleFactor: scale });
  const page = await context.newPage();
  await page.route(`${url}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    const file = join('dist', pathname === '/' ? 'index.html' : pathname);
    return route.fulfill({ path: file, contentType: mime[extname(file)] });
  });
  await page.goto(`${url}/#${id}`);
  await page.locator(`[data-calculator="${id}"] [aria-pressed=true]`).first().waitFor();
  const press = (action) => page.locator(`[data-calculator="${id}"] [data-do="${action}"]:visible`).click();
  return { page, press, type: (keys) => page.keyboard.type(keys), shot: async (name) => {
    await page.mouse.move(0, 0);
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
    await type('CAFEBABE^FFFFFFFF=');
    await type('DEADBEEF>10=');
    await type('(FF12345A&FFFF)|C0000000=');
    await type('DEADBEEF&FF00FF00');
    await shot('programmer-desktop');
  }
  for (const [name, view] of [['graphing-desktop', { ...desktop, theme: 'light' }], ['graphing-phone', phone]]) {
    const { page, press, shot } = await open(browser, 'graphing', view);
    const rows = ['a x^3 - 3x', 'a = 1', 'x² + y² = 9', 'tan x', 'A = (4, 3)'];
    for (const [i, text] of rows.entries()) {
      if (i > 0) await press('add');
      await page.locator('.graph-text').nth(i).fill(text);
    }
    await page.locator('.graph-text').nth(rows.length - 1).blur();
    if (name === 'graphing-phone') await press('list');
    const { x, y, width, height } = await page.locator('.graph-plot').boundingBox();
    await page.mouse.click(x + width / 2 - 20, y + height / 2 - 40); // elige la cúbica por su máximo, en (−1, 2)
    await page.mouse.click(x + width / 2 - 20, y + height / 2 - 40);
    await page.locator('.graph-reading').waitFor();
    await shot(name);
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
