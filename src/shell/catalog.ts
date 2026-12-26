import type { CalculatorManifest } from '@/core/contracts';

const manifests = import.meta.glob<CalculatorManifest>('/src/calculators/*/manifest.ts', { eager: true, import: 'default' });
const views = import.meta.glob<any>('/src/calculators/*/View.astro', { eager: true, import: 'default' });

/** Solo en compilación: cada carpeta de `calculators/` es una calculadora, sin listas que mantener. */
export const calculators = Object.entries(manifests)
  .map(([path, manifest]) => {
    const folder = path.split('/').at(-2);
    if (manifest.id !== folder) throw new Error(`El id «${manifest.id}» debe llamarse como su carpeta «${folder}»`);
    return { ...manifest, View: views[path.replace('manifest.ts', 'View.astro')] };
  })
  .sort((a, b) => a.order - b.order);
