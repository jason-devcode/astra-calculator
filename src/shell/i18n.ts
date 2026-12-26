import type { Dictionary, Dispose, I18n, Lang } from '@/core/contracts';
import { translate } from '@/core/translate';

type Load = (namespace: string, lang: Lang) => Promise<Dictionary>;

/** Mantiene en memoria solo los textos del idioma en uso. El cambio se publica cuando están todos. */
export function createI18n(load: Load, initial: Lang) {
  const wanted = new Set<string>();
  const listeners = new Set<() => void>();
  let words = new Map<string, Dictionary>();
  let lang = initial;
  let target = initial;

  /** Repite si, mientras cargaba, se pidió otro idioma u otro espacio de nombres. */
  async function sync(): Promise<void> {
    const goal = target;
    const names = [...wanted];
    const loaded = await Promise.all(names.map(async (name) => [name, await load(name, goal)] as const));
    if (goal !== target) return; // una petición más reciente se encarga
    if (names.length !== wanted.size) return sync();
    const changed = lang !== goal;
    words = new Map(loaded);
    lang = goal;
    if (changed) for (const listener of listeners) listener();
  }

  return {
    get lang() {
      return lang;
    },
    lookup: (namespace: string, key: string): string | undefined => words.get(namespace)?.[key],
    use(namespace: string): Promise<void> {
      wanted.add(namespace);
      return sync();
    },
    setLang(next: Lang): Promise<void> {
      target = next;
      return sync();
    },
    subscribe(listener: () => void): Dispose {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** La parte que recibe cada calculadora: ve sus textos y los comunes de `ui`. */
    scope(namespace: string): I18n {
      return {
        get lang() {
          return lang;
        },
        t(key, params) {
          const own = words.get(namespace);
          return translate(own && key in own ? own : words.get('ui'), key, params);
        },
        subscribe: this.subscribe,
      };
    },
  };
}
