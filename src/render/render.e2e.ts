import { expect, test } from '@playwright/test';

// Dibuja la misma escena con cada backend y lee píxeles reales.
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const { createScene } = await import(/* @vite-ignore */ '/src/render/scene.ts' as string);
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0 auto auto 0;width:100px;height:100px;z-index:99';
    document.body.append(host);
    const draw = (s: any) => {
      s.clear([0, 0, 0, 1]);
      s.rect(10, 10, 20, 20, [1, 0, 0, 1]);
      s.polyline(new Float32Array([0, 60, 40, 60, NaN, NaN, 60, 60, 100, 60]), 6, [0, 1, 0, 1]);
      s.rect(70, 10, 20, 20, [1, 1, 1, 0.5]);
      // Leer en el mismo turno que se dibuja: WebGL descarta el búfer después.
      const probe = document.createElement('canvas');
      probe.width = probe.height = 100;
      const ctx = probe.getContext('2d')!;
      ctx.drawImage(s.canvas, 0, 0, 100, 100);
      (window as any).pixels = [[20, 20], [20, 60], [50, 60], [80, 60], [80, 20], [50, 90]]
        .map(([x, y]) => [...ctx.getImageData(x!, y!, 1, 1).data.slice(0, 3)]);
    };
    (window as any).start = (prefer: string) => ((window as any).scene = createScene(host, draw, prefer));
    (window as any).host = host;
  });
});

const expected = [[255, 0, 0], [0, 255, 0], [0, 0, 0], [0, 255, 0], [128, 128, 128], [0, 0, 0]];
const close = (pixels: number[][]) => {
  expect(pixels).toHaveLength(expected.length);
  pixels.flat().forEach((v, i) => expect(Math.abs(v - expected.flat()[i]!), `canal ${i}`).toBeLessThanOrEqual(2));
};

for (const backend of ['webgl', 'canvas2d']) {
  test(`${backend} pinta la escena esperada`, async ({ page }) => {
    const result = await page.evaluate((b) => [(window as any).start(b).backend, (window as any).pixels], backend);
    expect(result[0]).toBe(backend);
    close(result[1]);
  });
}

test('sin WebGL recurre a Canvas 2D', async ({ page }) => {
  const backend = await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: any[]) {
      return type === 'webgl' ? null : (original as any).call(this, type, ...rest);
    } as any;
    return (window as any).start('webgl').backend;
  });
  expect(backend).toBe('canvas2d');
  close(await page.evaluate(() => (window as any).pixels));
});

test('si se pierde el contexto WebGL redibuja en Canvas 2D', async ({ page }) => {
  await page.evaluate(() => {
    (window as any).start('webgl');
    (window as any).pixels = [];
    (window as any).host.querySelector('canvas').getContext('webgl').getExtension('WEBGL_lose_context').loseContext();
  });
  await expect.poll(() => page.evaluate(() => (window as any).scene.backend)).toBe('canvas2d');
  close(await page.evaluate(() => (window as any).pixels));
  expect(await page.evaluate(() => (window as any).host.querySelectorAll('canvas').length)).toBe(1);
});

test('al descartar la escena no queda ningún canvas', async ({ page }) => {
  await page.evaluate(() => (window as any).start('webgl').dispose());
  await page.waitForTimeout(100); // margen para un webglcontextlost tardío
  expect(await page.evaluate(() => (window as any).host.childElementCount)).toBe(0);
});
