/**
 * Interactividad declarativa: el HTML dice qué hace cada nodo y aquí solo se conecta.
 *
 *   data-do="accion:arg"   al pulsar llama a handlers.accion("arg")
 *   data-key="Enter ="     teclas (event.key separadas por espacio) que pulsan ese nodo
 *   data-text="x"          textContent = view.x
 *   data-show="x"          visible si se cumple
 *   data-pressed="x"       aria-pressed
 *   data-enabled="x"       disabled = no se cumple
 *   data-set="x"           escribe view.x en el atributo data-x; con "y=x", en data-y
 *   data-value="x"         valor de un campo de texto
 *   data-input="accion:arg" al escribir en el campo llama a handlers.accion("arg", texto)
 *   data-each="x"          repite su <template> por cada elemento de view.x (array inmutable)
 *
 * Condición: "x" (verdadero) o "x=valor" (igualdad como texto).
 */
import type { Dispose } from '@/core/contracts';

export type View = Readonly<Record<string, unknown>>;
export type Handlers = Readonly<Record<string, (arg: string, text: string) => void>>;

const test = (view: View, expression: string): boolean => {
  const [key, expected] = expression.split('=') as [string, string?];
  return expected === undefined ? Boolean(view[key]) : String(view[key]) === expected;
};

type Binder = {
  read(view: View, expression: string): unknown;
  write(element: HTMLElement, value: unknown, expression: string): void;
};

const binders: Record<string, Binder> = {
  text: { read: (v, x) => String(v[x] ?? ''), write: (el, value) => void (el.textContent = value as string) },
  show: { read: test, write: (el, value) => void (el.hidden = !value) },
  pressed: { read: test, write: (el, value) => el.setAttribute('aria-pressed', String(value)) },
  enabled: { read: test, write: (el, value) => void ((el as HTMLButtonElement).disabled = !value) },
  set: {
    read: (v, x) => v[x.split('=').at(-1)!],
    write: (el, value, x) => el.setAttribute(`data-${x.split('=')[0]}`, String(value)),
  },
  value: {
    read: (v, x) => String(v[x] ?? ''),
    write(el, value) {
      const field = el as HTMLInputElement;
      if (field.value !== value) field.value = value as string; // sin mover el cursor de quien escribe
    },
  },
  each: {
    read: (v, x) => v[x],
    write(el, value) {
      const template = el.querySelector('template')!;
      const items = (value as View[]).map((item) => {
        const fragment = template.content.cloneNode(true) as DocumentFragment;
        bindView(fragment)(item);
        return fragment;
      });
      el.replaceChildren(template, ...items);
    },
  },
};

/** Busca los nodos una sola vez; cada actualización escribe solo lo que cambió. */
export function bindView(root: ParentNode): (view: View) => void {
  const unset = Symbol();
  const bindings = Object.entries(binders).flatMap(([name, binder]) =>
    [...root.querySelectorAll<HTMLElement>(`[data-${name}]`)].map((element) => ({
      element, binder, expression: element.getAttribute(`data-${name}`)!, last: unset as unknown,
    })),
  );
  return (view) => {
    for (const binding of bindings) {
      const value = binding.binder.read(view, binding.expression);
      if (value === binding.last) continue;
      binding.last = value;
      binding.binder.write(binding.element, value, binding.expression);
    }
  };
}

/** Si el usuario está escribiendo en un campo: el teclado y el portapapeles son suyos. */
export const isEditing = (): boolean => document.activeElement?.matches('input, textarea') ?? false;

/** Si hay un panel o una pregunta delante: las teclas no son para lo que hay detrás. */
export const isCovered = (): boolean => document.querySelector(':popover-open:not(.toast), dialog[open]') !== null;

/** Un único listener por raíz para clics y otro para teclado. */
export function bindActions(root: HTMLElement, handlers: Handlers): Dispose {
  const stop = new AbortController();
  const { signal } = stop;
  const call = (action: string, text = ''): void => {
    const [name, ...arg] = action.split(':');
    handlers[name!]?.(arg.join(':'), text);
  };

  root.addEventListener('click', (event) => {
    const target = (event.target as Element).closest<HTMLElement>('[data-do]');
    if (!target || !root.contains(target)) return;
    call(target.dataset['do']!);
  }, { signal });

  root.addEventListener('input', (event) => {
    const field = event.target as HTMLInputElement;
    if (field.dataset['input']) call(field.dataset['input'], field.value);
  }, { signal });

  // El ratón no roba el foco: así Enter sigue siendo «igual» tras pulsar una tecla.
  root.addEventListener('mousedown', (event) => {
    if ((event.target as Element).closest('[data-do]')) event.preventDefault();
  }, { signal });

  const keys = new Map<string, HTMLElement>();
  for (const element of root.querySelectorAll<HTMLElement>('[data-key]')) {
    for (const key of element.dataset['key']!.split(' ')) keys.set(key, element);
  }
  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // Un control enfocado con Tab conserva su Enter, y un panel abierto su Escape.
    if (event.key === 'Enter' && (event.target as Element).closest('button, a')) return;
    if (isEditing() || isCovered()) return;
    const element = keys.get(event.key);
    if (!element) return;
    event.preventDefault();
    element.click();
  }, { signal });

  return () => stop.abort();
}
