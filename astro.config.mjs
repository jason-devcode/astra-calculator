import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

// TAURI_DEV_HOST lo define `tauri android dev` para que el dispositivo alcance el servidor.
const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  output: 'static',
  devToolbar: { enabled: false },
  server: { port: 4321, host: host ?? false },
  // Sin nada en línea: la CSP de Tauri solo admite 'self'.
  build: { inlineStylesheets: 'never' },
  vite: {
    plugins: [tailwindcss()],
    build: { assetsInlineLimit: 0 },
    server: { strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  },
});
