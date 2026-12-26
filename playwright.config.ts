import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: ['src/**/*.e2e.ts', 'tests/**/*.e2e.ts'],
  fullyParallel: true,
  // En GitHub, un fallo se repite una vez: si entonces pasa, queda anotado como inestable en vez de ocultarse.
  retries: process.env['CI'] ? 1 : 0,
  // En GitHub, cada fallo aparece también como anotación en la página de la ejecución.
  reporter: process.env['CI'] ? [['github'], ['line']] : 'list',
  use: { baseURL: 'http://localhost:4321', channel: 'chrome', locale: 'es-ES' }, // el Chrome del sistema: sin descargas
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'] } },
    { name: 'movil', use: { ...devices['Pixel 7'] } },
  ],
  webServer: { command: 'pnpm dev --ignore-lock' /* siempre en primer plano */, url: 'http://localhost:4321', reuseExistingServer: true },
});
