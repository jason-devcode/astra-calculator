// node scripts/check-android.mjs <carpeta con los apk>
// Con un emulador arrancado: instala los APK que admite, calcula pulsando la pantalla y
// comprueba que ni las barras del sistema ni el teclado tapan la app. Deja una captura de cada uno.
import { execFileSync } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const APP = 'dev.jasondevcode.astra';
const folder = process.argv[2];
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1e8 });
const shell = (...args) => adb('shell', ...args);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const box = (text) => {
  const [left, top, right, bottom] = text.match(/\d+/g).map(Number);
  return { left, top, right, bottom };
};

/** Nodos accesibles de la pantalla: nombre y posición, también los de la web. */
function screen() {
  shell('uiautomator', 'dump', '/sdcard/ui.xml');
  return [...adb('exec-out', 'cat', '/sdcard/ui.xml').matchAll(/<node [^>]*>/g)].map(([node]) => {
    const attribute = (name) => new RegExp(` ${name}="([^"]*)"`).exec(node)?.[1] ?? '';
    return { name: attribute('content-desc') || attribute('text'), text: attribute('text'), ...box(attribute('bounds')) };
  });
}
async function until(what, find) {
  let last = [];
  for (let i = 0; i < 30; i++) {
    try {
      last = screen();
      const found = find(last);
      if (found) return found;
    } catch {
      // uiautomator falla mientras la pantalla se está moviendo
    }
    await wait(1000);
  }
  throw new Error(`No aparece ${what}. En pantalla: ${last.map(({ name }) => name).filter(Boolean).slice(0, 40).join(' | ')}`);
}
const named = (name) => (nodes) => nodes.find((node) => node.name === name && node.right > node.left);
async function tap(name) {
  const { left, top, right, bottom } = await until(`«${name}»`, named(name));
  shell('input', 'tap', String((left + right) >> 1), String((top + bottom) >> 1));
  await wait(250);
}

/** Pasa a otra calculadora. Detrás del menú sigue el título de la abierta: si se llama igual, la entrada del menú es la de más abajo. */
async function open(title) {
  await tap('Switch calculator');
  const isOpen = named('Sheets and notes');
  const entry = await until(`«${title}» en el menú`, (nodes) => isOpen(nodes) && nodes.filter((node) => node.name === title && node.right > node.left).sort((a, b) => b.top - a.top)[0]);
  shell('input', 'tap', String((entry.left + entry.right) >> 1), String((entry.top + entry.bottom) >> 1));
  await until('la calculadora sin el menú delante', (nodes) => !isOpen(nodes) && named(title)(nodes));
}

/** Alto de las barras del sistema, según Android. */
function bars() {
  const dump = shell('dumpsys', 'window', 'displays') + shell('dumpsys', 'window');
  const frame = (type) => {
    const found = new RegExp(`type=${type}[^\\n]*?frame=(\\[[^\\n]*?\\]\\[[^\\n]*?\\])`).exec(dump);
    return found && box(found[1]);
  };
  return { status: frame('statusBars'), navigation: frame('navigationBars') };
}

/** Con la letra del sistema ampliada, el número no puede invadir lo que tiene debajo. */
async function checkLargeText() {
  await open('Programmer');
  const binary = await until('la fila BIN', (nodes) => nodes.find(({ name }) => /^BIN\b/.test(name)));
  shell('input', 'tap', String((binary.left + binary.right) >> 1), String((binary.top + binary.bottom) >> 1));
  for (const digit of '10100110') await tap(digit);
  // El mismo texto está en la pantalla y en la fila BIN: interesa el de arriba.
  const number = await until('1010 0110', (nodes) => nodes.filter(({ text }) => text === '1010 0110').sort((a, b) => a.top - b.top)[0]);
  const sign = await until('el selector de signo', named('Signed decimal'));
  assert(number.bottom <= sign.top, `El número (hasta ${number.bottom}) invade el selector de signo (desde ${sign.top})`);
  await tap('Clear all');
}

/** Con el teclado abierto, la app se encoge: lo de abajo sube y no queda tapado. */
async function checkKeyboard(abi) {
  await open('Handwriting');
  const copy = named('Copy LaTeX'), before = await until('«Copy LaTeX»', copy);
  await tap('More');
  await tap('Layers');
  const field = await until('el nombre de la capa', (nodes) => nodes.find(({ text }) => text === 'Layer 1'));
  shell('input', 'tap', String((field.left + field.right) >> 1), String((field.top + field.bottom) >> 1));
  const after = await until('«Copy LaTeX» por encima del teclado', (nodes) => { const found = copy(nodes); return found && found.bottom < before.bottom - 300 && found; });
  writeFileSync(`android-keyboard-${abi}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }));
  console.log(`::notice title=Android keyboard ${abi}::The last row moved from ${before.bottom} to ${after.bottom}`);
}

async function check(file, abi) {
  try {
    shell('pm', 'uninstall', APP);
  } catch {
    // no estaba instalada
  }
  adb('install', '--abi', abi, join(folder, file));
  shell('am', 'start', '-W', '-n', `${APP}/.MainActivity`);
  const title = await until('el título', (nodes) => ['Standard', 'Scientific', 'Programmer'].map((name) => named(name)(nodes)).find(Boolean));
  for (const key of ['5', 'Add', '3', 'Calculate']) await tap(key);
  await until('el resultado 8', (nodes) => nodes.find(({ text, right, bottom, top }) => text === '8' && right > title.right && bottom - top > 60));
  await checkLargeText();
  const { status, navigation } = bars();
  const equals = await until('la tecla =', named('Calculate'));
  writeFileSync(`android-${abi}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }));
  const facts = `5+3=8; title ${title.top}-${title.bottom}, status bar to ${status?.bottom}; = ${equals.top}-${equals.bottom}, navigation bar from ${navigation?.top}`;
  assert(status && navigation, `No se han podido medir las barras: ${facts}`);
  assert(title.top >= status.bottom, `La barra de estado tapa el título: ${facts}`);
  assert(title.top - status.bottom < 100, `El espacio de la barra de estado se reserva dos veces: ${facts}`);
  assert(equals.bottom <= navigation.top, `La barra de navegación tapa las teclas: ${facts}`);
  console.log(`::notice title=Android ${abi}::${facts}`);
  await checkKeyboard(abi);
}

// Que el motivo de un fallo se lea en la página de la ejecución.
process.on('uncaughtException', (error) => {
  console.log(`::error title=Android::${error.message.replaceAll('\n', '%0A')}`);
  try {
    writeFileSync('android-failure.png', execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }));
  } catch {
    // sin captura
  }
  process.exit(1);
});

shell('settings', 'put', 'secure', 'show_ime_with_hard_keyboard', '1'); // el emulador tiene teclado físico
shell('settings', 'put', 'system', 'font_scale', '1.3'); // letra ampliada, como la tiene mucha gente
const supported = shell('getprop', 'ro.product.cpu.abilist').trim().split(',');
console.log(`El emulador admite: ${supported.join(', ')}`);
const names = { 'arm64-v8a': 'arm64-v8a', 'armeabi-v7a': 'armeabi-v7a', x86: 'x86', x86_64: 'x86_64' };
let tested = 0;
for (const file of readdirSync(folder).filter((name) => name.endsWith('.apk')).sort().reverse()) {
  const abi = Object.keys(names).sort((a, b) => b.length - a.length).find((name) => file.includes(`-${name}.apk`));
  if (!supported.includes(abi)) {
    console.log(`::notice title=Android ${abi}::Not opened: this emulator cannot run it`);
    continue;
  }
  await check(file, abi);
  tested++;
}
assert(tested > 0, 'El emulador no admite ningún APK');
