<div align="center">

<img src="public/icon.svg" width="112" alt="Astra Calculator icon">

# Astra Calculator

**A programmer, graphing, scientific and standard calculator that also turns handwritten formulas into LaTeX. For desktop, Android and iPhone, built with Tauri, Astro and vanilla TypeScript.**

<h3>⬇️ Download the app</h3>

Free. Click your system and the download starts:

<a href="https://github.com/jason-devcode/astra-calculator/releases/latest/download/astra-calculator-windows-x64-setup.exe"><img src="https://img.shields.io/badge/%E2%AC%87%20Download%20for-Windows-2563eb?style=for-the-badge" alt="Download for Windows" height="40"></a>
<a href="https://github.com/jason-devcode/astra-calculator/releases/latest/download/astra-calculator-android-arm64-v8a.apk"><img src="https://img.shields.io/badge/%E2%AC%87%20Download%20for-Android-2563eb?style=for-the-badge&logo=android&logoColor=white" alt="Download for Android" height="40"></a><br>
<a href="https://github.com/jason-devcode/astra-calculator/releases/latest/download/astra-calculator-linux-x64.AppImage"><img src="https://img.shields.io/badge/%E2%AC%87%20Download%20for-Linux-2563eb?style=for-the-badge&logo=linux&logoColor=white" alt="Download for Linux" height="40"></a>
<a href="https://github.com/jason-devcode/astra-calculator/releases/latest/download/astra-calculator-linux-x64.deb"><img src="https://img.shields.io/badge/%E2%AC%87%20Download%20for-Debian%20%2F%20Ubuntu-2563eb?style=for-the-badge&logo=debian&logoColor=white" alt="Download for Debian / Ubuntu" height="40"></a><br>
<a href="https://jason-devcode.github.io/astra-calculator/"><img src="https://img.shields.io/badge/%E2%AC%87%20Install%20on-iPhone%20%2F%20iPad-2563eb?style=for-the-badge&logo=apple&logoColor=white" alt="Install on iPhone / iPad" height="40"></a>

On iPhone and iPad, open that link in Safari and tap *Share* → *Add to Home Screen*. It also works in any other browser.

[Older phones, requirements and how to check the files](#download) · [All releases](https://github.com/jason-devcode/astra-calculator/releases)

[![Tests](https://github.com/jason-devcode/astra-calculator/actions/workflows/tests.yml/badge.svg)](https://github.com/jason-devcode/astra-calculator/actions/workflows/tests.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-31447e.svg)](LICENSE)
![Tauri 2](https://img.shields.io/badge/Tauri-2-31447e?logo=tauri&logoColor=white)
![Astro 7](https://img.shields.io/badge/Astro-7-31447e?logo=astro&logoColor=white)
![TypeScript 6](https://img.shields.io/badge/TypeScript-6-31447e?logo=typescript&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-31447e?logo=tailwindcss&logoColor=white)

<img src="docs/screenshots/programmer-desktop.png" width="840" alt="Programmer calculator masking a hexadecimal number, with its value in four bases, logic gates, history and memory">

<table>
<tr>
<td align="center"><img src="docs/screenshots/graphing-desktop.png" width="590" alt="Graphing calculator with a cubic, a circle, a cosine and a point, showing the maximum of the cubic, light theme"></td>
<td align="center"><img src="docs/screenshots/graphing-phone.png" width="190" alt="The same graph on a phone, dark theme, with a slider under it"></td>
</tr>
</table>

</div>

Several calculators share one small core, like planets around the same star. Each one lives in its own folder and knows nothing about the others: add one, or delete one, and the rest of the app keeps working.

- [Highlights](#highlights)
- [Tour](#tour)
- [Getting started](#getting-started)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Architecture](#architecture)
- [Testing](#testing)
- [Roadmap](#roadmap)

## Highlights

- **True integer registers.** The programmer calculator behaves like 8, 16, 32 and 64-bit hardware, signed or unsigned.
- **Exact decimals.** `0.1 + 0.2` is `0.3`. The scientific calculator works with 40 significant digits and shows 20.
- **Edit anywhere.** Click between two digits, or use the arrow keys, to insert or delete right there. Results can be corrected too.
- **Remembers your work.** History, memory and preferences are still there when you reopen the app.
- **Graphs that respond.** Functions, equations such as `x² + y² = 9`, draggable points and sliders. Tap a curve to read roots, extremes and intersections.
- **Handwriting to LaTeX.** Write on the screen, load a photo or point the camera at paper. Everything is read on your device.
- **Calculation sheets.** Save results from any calculator with your own notes, in as many named sheets as you need, and export everything as a `.zip`.
- **Fits your system.** Light, dark or automatic theme; English, Spanish or automatic language.
- **Light.** About 68 KB of compressed JavaScript in total. The only third-party runtime libraries are ONNX Runtime and [perfect-freehand](https://github.com/steveruizok/perfect-freehand), used by the handwriting module alone. Each calculator and language is loaded only when needed.
- **Responsive.** Designed mobile first, from 320 px wide phones to desktop windows.

## Tour

### Programmer

<table>
<tr>
<td width="33%" align="center"><img src="docs/screenshots/programmer-keypad.png" width="260" alt="Programmer calculator applying a bit mask in hexadecimal"></td>
<td width="33%" align="center"><img src="docs/screenshots/programmer-bits.png" width="260" alt="Bit editor building a 32-bit mask"></td>
<td width="33%" align="center"><img src="docs/screenshots/programmer-range.png" width="260" alt="Notice explaining that a signed byte goes from -128 to 127"></td>
</tr>
<tr>
<td align="center">HEX, DEC, OCT and BIN at a glance</td>
<td align="center">Toggle bits and combine them with logic gates</td>
<td align="center">Clear limits when a number does not fit</td>
</tr>
</table>

Logic gates, shifts, rotations (also through carry), parentheses with precedence, and a bit editor. Overflow wraps around exactly as it would in a register.

### Handwriting

<div align="center"><img src="docs/screenshots/handwriting-desktop.png" width="840" alt="A page with a handwritten sum in a box and its LaTeX preview, a cartesian plane with two vectors, a triangle with its angles and notes"></div>

<table>
<tr>
<td width="33%" align="center"><img src="docs/screenshots/handwriting-page.png" width="260" alt="A handwritten sum on the page and the clean formula under it"></td>
<td width="33%" align="center"><img src="docs/screenshots/handwriting-preview.png" width="260" alt="Notebook paper with two formulas and the LaTeX preview of the first one"></td>
<td width="33%" align="center"><img src="docs/screenshots/handwriting-geometry.png" width="260" alt="A cartesian plane with two vectors, its options, and a triangle with its angles"></td>
</tr>
<tr>
<td align="center">Write, and read the clean formula below</td>
<td align="center">Preview, copy or correct each formula where it is</td>
<td align="center">Draw planes, vectors, triangles and angles</td>
</tr>
<tr>
<td width="33%" align="center"><img src="docs/screenshots/handwriting-resize.png" width="260" alt="A selected formula with handles to resize it and its actions"></td>
<td width="33%" align="center"><img src="docs/screenshots/handwriting-camera.png" width="260" alt="The camera reading a formula on squared paper inside a focus box"></td>
<td width="33%" align="center"><img src="docs/screenshots/handwriting-note.png" width="260" alt="A saved note with the image, the formula, its LaTeX and a comment"></td>
</tr>
<tr>
<td align="center">Move it, resize it or adjust a single stroke</td>
<td align="center">Read paper live, inside a focus box</td>
<td align="center">Keep it with its image and your notes</td>
</tr>
</table>

The pen is smooth and follows your speed or your stylus pressure, with three widths and an eraser. **Smart stroke** straightens lines, rounds circles and cleans up letters as you lift it.

Write a formula by hand and get its LaTeX. It is read on your device, with nothing sent anywhere. The clean formula appears under your writing; tap any symbol to pick another reading. Scratch something out to erase it.

The page has no edges: zoom from 10% to 3000% and write as many formulas as you like, each in its own place.

- **Room to write.** One row of tools; everything else unfolds when you need it. Fold the formula away, or go full screen and keep writing.
- **Several formulas.** The app works out which strokes belong together. If it gets it wrong, circle them and say so.
- **LaTeX at a glance.** Every formula has a small `TeX` button that previews it, copies it or lets you correct it.
- **LaTeX on the page.** Turn any formula into LaTeX right where you wrote it, move it, correct it, and go back to your handwriting whenever you want. Download the page as an image, or the whole canvas as a PDF.
- **Notebook paper.** Squares or ruled lines at the spacing you choose, with a magnet that settles each formula on its line.
- **Pick it up and move it.** Hold a formula until it lifts, or drag the handle next to it, and drop it anywhere.
- **Select and resize.** Tap a shape, or circle what you wrote, to move, resize, duplicate or delete it. Undo and redo everything.
- **Adjust strokes.** If a formula is misread, move or stretch a single stroke and watch its LaTeX change.
- **Drawing mode.** One button switches between writing formulas and drawing freely. Drawings are never read as math.
- **Geometry.** Triangles and angles with letters, Greek ones included, or their degrees. Cartesian planes with your own divisions and axis names. Vectors with a name that snap to the plane and travel with it.
- **Text and shapes.** Add notes, arrows, boxes, circles and speech bubbles around your formulas. They are never read as math.
- **Layers.** Name them, hide them, group them in folders, and export or import them.
- **Sessions.** Everything is saved as you go and comes back at once as you left it, LaTeX included. Export the whole session to a file and open it on another device.
- **Your finger does not get in the way.** A loupe shows what it covers, or the ink can come out just above it.

It also reads paper:

- **Photo.** Load one and circle the formula you want.
- **Images.** Paste a screenshot with Ctrl + V, drop a file on the page, load a photo, or point the camera at paper with an optional focus box. Freeze the camera to adjust a still image.
- **Filters in layers.** Turn the writing into clean vector strokes, remove squared paper, remove the paper color, edges, smoothing, sharpness, blur, brightness, contrast and gamma. Reorder them, hide them, or let the app choose. What you see is what gets read.
- **Correct it.** Pick another reading for a symbol, or press the keyboard button and type the LaTeX yourself.
- **Keep it.** Save the formula to your sheets with the piece of image it came from, and export every sheet as a `.zip` with the text, the data and the images.

Short, sharp formulas read well, handwritten or printed. Long or blurry lines and matrices of fractions still come out with mistakes, and the camera has not been tried on many phones yet.

The models in `src/calculators/handwriting/model/` were trained on [MathWriting](https://arxiv.org/abs/2404.10690) and are licensed CC BY-NC-SA 4.0, not MIT: no commercial use.

### Graphing

Works the way GeoGebra's graphing calculator does. Type `x^2 - 3`, `g(x) = f(x) + 1`, `x² + y² = 9` or `(1, 2)`; write `a = 2` to get a slider with its own limits and step, or press play to animate it. You write inside the formula itself: tap any part to place the cursor, or drag to select. Drag to move, pinch or scroll to zoom, and tap a curve to read it. Settings cover axis ranges, names and units, curve thickness and what is shown. Save the whole graph to a sheet with your notes and open it again later.

### Scientific

<div align="center"><img src="docs/screenshots/scientific-desktop-dark.png" width="840" alt="Scientific calculator with its history and memory panel, dark theme"></div>

<table>
<tr>
<td width="50%" align="center"><img src="docs/screenshots/demo.gif" width="300" alt="Animation: calculating 1250 times the sine of 30 degrees, then correcting a digit in the result with the cursor"></td>
<td width="50%" align="center"><img src="docs/screenshots/scientific-variants.png" width="300" alt="Scientific calculator showing inverse hyperbolic functions, light theme"></td>
</tr>
<tr>
<td align="center">Calculate, then fix a digit in place with the cursor</td>
<td align="center"><b>2nd</b> and <b>Hyp</b> switch the keys to their variants</td>
</tr>
</table>

Trigonometry in degrees, radians and gradians, hyperbolic functions, logarithms, powers, roots, factorials and scientific notation. Expressions read as you would write them: `5 + sin(30°)`. Exact cases are exact: the sine of 180° is 0, and the tangent of 90° is reported as undefined.

### Standard

Everyday sums with exact decimals. After `+` or `−`, a percentage applies to the running total: `200 + 10%` is `220`.

### Light theme

<div align="center"><img src="docs/screenshots/scientific-desktop-light.png" width="840" alt="Scientific calculator, light theme"></div>

## Getting started

### Download

These links always download the latest version:

| System | File |
| --- | --- |
| Windows 10 and 11 | [`astra-calculator-windows-x64-setup.exe`](https://github.com/jason-devcode/astra-calculator/releases/latest/download/astra-calculator-windows-x64-setup.exe) |
| Any recent Linux distribution | [`astra-calculator-linux-x64.AppImage`](https://github.com/jason-devcode/astra-calculator/releases/latest/download/astra-calculator-linux-x64.AppImage) (make it executable and open it) |
| Debian, Ubuntu and derivatives | [`astra-calculator-linux-x64.deb`](https://github.com/jason-devcode/astra-calculator/releases/latest/download/astra-calculator-linux-x64.deb) |
| Android, most devices since about 2017 (ARMv8-A) | [`astra-calculator-android-arm64-v8a.apk`](https://github.com/jason-devcode/astra-calculator/releases/latest/download/astra-calculator-android-arm64-v8a.apk) |
| Android, older devices (ARMv7-A) | [`astra-calculator-android-armeabi-v7a.apk`](https://github.com/jason-devcode/astra-calculator/releases/latest/download/astra-calculator-android-armeabi-v7a.apk) |
| Android on x86: Chromebooks and emulators | [`astra-calculator-android-x86_64.apk`](https://github.com/jason-devcode/astra-calculator/releases/latest/download/astra-calculator-android-x86_64.apk), or [`astra-calculator-android-x86.apk`](https://github.com/jason-devcode/astra-calculator/releases/latest/download/astra-calculator-android-x86.apk) on old 32-bit systems |
| iPhone and iPad (iOS 17 or later) | No file: [open the web app](https://jason-devcode.github.io/astra-calculator/) in Safari and tap *Share* → *Add to Home Screen* |

Every change that passes the tests becomes a new version. Install it over the one you have: your sheets and settings stay.

On iPhone, open the app once from its new icon while online, and leave it open for a moment: it saves about 32 MB so that everything works offline. Your sheets live inside that app, so export them before deleting it.

On Android you need version 7.0 or later, with *Android System WebView* 114 or later; it updates itself from the Play Store. Android asks for permission to install apps from outside the store. The Windows and Linux files are not digitally signed, so Windows may show a warning before opening the installer. Each release lists the SHA-256 hash of every file. To check a download on Linux, run this in the folder with the file and `SHA256SUMS.txt`:

```bash
sha256sum --check --ignore-missing SHA256SUMS.txt
```

### Run from source

**You need** [Node.js](https://nodejs.org) 22.23.4 or later and [pnpm](https://pnpm.io) 12. For the desktop window, also [Rust](https://rustup.rs) and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system. On Debian and Ubuntu:

```bash
sudo apt install libwebkit2gtk-4.1-dev librsvg2-dev libssl-dev libxdo-dev libayatana-appindicator3-dev build-essential curl wget file
```

**Run it:**

```bash
git clone https://github.com/jason-devcode/astra-calculator.git
cd astra-calculator
pnpm install
pnpm tauri dev    # desktop app
pnpm dev          # or in the browser, at http://localhost:4321
```

| Platform | Status |
| --- | --- |
| Linux | Tested |
| Windows | Built, installed and opened automatically; not tested by hand yet |
| macOS | Supported by Tauri, not tested yet |
| Android | Built automatically; opened on an emulator before each final release, and running on a real phone |
| iPhone and iPad | Web app, tested offline in Chrome; not tested on a real device yet |

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `Enter` or `=` | Calculate |
| `Esc` / `Delete` / `Backspace` | Clear all / clear entry / delete a digit |
| `←` `→` `Home` `End` | Move the cursor |
| `F9` | Change sign |
| `Ctrl+C` / `Ctrl+V` | Copy the value / paste a number |
| `%` | Remainder |
| `s` `o` `t` · `l` `n` · `p` | Scientific: sin, cos, tan · log, ln · π |
| `^` `@` `q` `r` `!` `x` | Scientific: power, √, x², 1/x, factorial, exponent |
| `&` `\|` `^` `~` · `<` `>` | Programmer: And, Or, Xor, Not · shift left, right |

## Architecture

```mermaid
flowchart TD
    shell["<b>shell</b><br>finds, mounts and unmounts calculators"]
    sci["<b>calculators/scientific</b>"]
    prog["<b>calculators/programmer</b>"]
    std["<b>calculators/standard</b>"]
    plot["<b>calculators/graphing</b>"]
    ink["<b>calculators/handwriting</b>"]
    next["<b>calculators/…</b>"]
    ui["<b>ui</b><br>components, themes, declarative bindings"]
    core["<b>core</b><br>contracts, expressions, decimals, storage"]
    sheets["<b>sheets</b><br>notes, formulas, images, export"]
    render["<b>render</b><br>WebGL with Canvas 2D fallback"]
    shell -. "injects storage, language and graphics" .-> sci & prog & std & plot & ink & next
    shell --> render & sheets
    sheets --> ui & core
    sci & prog & std & plot & ink & next --> ui & core
    render --> core
```

- **Discovery, not registration.** Every folder in `src/calculators/` is a calculator. There is no list to maintain, and an automated check builds the app after adding one and after deleting each of the existing ones.
- **Pure engines.** User actions are plain data handled by a pure reducer, so all the logic can be tested without a browser.
- **HTML first.** Astro renders the whole interface at build time. Small `data-*` attributes connect it to the state, with no UI framework.
- **Functions are data.** Adding a function means adding one object to a list, plus its name in each language. Its key shows up on its own.

Create a new calculator from the template with:

```bash
pnpm new:calculator statistics "Estadística" "Statistics"
```

### Documentation

The project documentation is written in Spanish as HTML files split into addressable sections, so that people can browse it and tools can query just the part they need:

```bash
pnpm ctx                                       # index of every section
pnpm ctx '#rules'                              # one section
pnpm ctx '[data-kind=task][data-status=todo]'  # pending work
```

Start with [docs/index.html](docs/index.html). Each calculator documents itself in its own `module.html`.

## Testing

```bash
pnpm test      # unit, precision, memory and performance tests
pnpm test:module programmer    # only one module
pnpm verify    # everything, including browser tests (requires Chrome)
```

Every push runs all of them on GitHub Actions. Expected values always come from an independent source, never from repeating the implementation:

- Scientific functions are compared with [`bc`](https://www.gnu.org/software/bc/) to 38 significant digits.
- Integer arithmetic is compared with JavaScript's native integers, for 8, 16, 32 and 64 bits, signed and unsigned.
- Random key sequences check that no input can break a calculator.
- Handwriting is checked with formulas written by a real person, and photos and the camera with drawn paper: shadows, grids and chalk.
- Browser tests cover layout from 320 px, text contrast in both themes, languages, storage and WebGL output.

## Roadmap

- [x] Programmer calculator
- [x] Scientific calculator
- [x] Standard calculator
- [x] Automatic builds for Linux, Windows and Android
- [x] Calculation sheets with notes
- [x] Graphing calculator, drawn with WebGL
- [x] Handwriting to LaTeX, from the screen, photos or the camera
- [x] Export sheets with their images
- [x] Installable web app, for iPhone
- [ ] Better reading of long lines, learning from corrected notes

## License

[MIT](LICENSE) © 2026 jason-devcode, except the handwriting models, which are [CC BY-NC-SA 4.0](src/calculators/handwriting/model/LICENSE.md).
