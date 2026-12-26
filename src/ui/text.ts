import type { Dictionary, Lang } from '@/core/contracts';

/**
 * Texto que un componente puede pintar al compilar y el shell traducir después.
 * - cadena: no se traduce (símbolos, siglas)
 * - clave de un diccionario: creada con `texts()`
 * - todos los idiomas a la vez: solo para títulos, que se ven antes de cargar su diccionario
 */
export type Text = string | { readonly key: string; readonly text: string } | Readonly<Record<Lang, string>>;

/** `const t = texts('programa', es)` → `t('guardar')`. El español es el idioma del HTML compilado. */
export const texts = <D extends Dictionary>(namespace: string, words: D) =>
  (key: keyof D & string): Text => ({ key: `${namespace}:${key}`, text: words[key]! });

const plain = (text: Text): string => (typeof text === 'string' ? text : 'key' in text ? text.text : text.es);

const TARGETS = { text: 'data-t-text', label: 'aria-label', title: 'title', placeholder: 'placeholder' } as const;

/** Atributos de un nodo traducible. El contenido se pinta aparte con `textOf`. */
export function mark(parts: { readonly [T in keyof typeof TARGETS]?: Text | undefined }): Record<string, string> {
  const attributes: Record<string, string> = {};
  for (const [target, text] of Object.entries(parts) as [keyof typeof TARGETS, Text | undefined][]) {
    if (text === undefined) continue;
    if (target !== 'text') attributes[TARGETS[target]] = plain(text);
    if (typeof text !== 'string') attributes[`data-t-${target}`] = 'key' in text ? text.key : JSON.stringify(text);
  }
  return attributes;
}

export const textOf = plain;

/** Traduce los nodos marcados. `lookup` devuelve undefined si ese diccionario no está cargado. */
export function translateNodes(root: ParentNode, lang: Lang, lookup: (namespace: string, key: string) => string | undefined): void {
  // Las plantillas también: de ellas saldrán los próximos elementos de las listas.
  for (const template of root.querySelectorAll('template')) translateNodes(template.content, lang, lookup);
  for (const target of Object.keys(TARGETS) as (keyof typeof TARGETS)[]) {
    for (const node of root.querySelectorAll(`[data-t-${target}]`)) {
      const source = node.getAttribute(`data-t-${target}`)!;
      const [namespace, key] = source.split(':') as [string, string];
      const text = source.startsWith('{') ? (JSON.parse(source) as Record<Lang, string>)[lang] : lookup(namespace, key);
      if (text === undefined) continue;
      if (target === 'text') node.textContent = text;
      else node.setAttribute(TARGETS[target], text);
    }
  }
}
