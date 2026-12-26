/** Catálogo ordenado por inserción. Falla pronto ante ids duplicados o desconocidos. */
export class Registry<T extends { readonly id: string }> {
  readonly #items = new Map<string, T>();

  constructor(items: Iterable<T> = []) {
    for (const item of items) this.add(item);
  }

  add(item: T): this {
    if (this.#items.has(item.id)) throw new Error(`Id duplicado: ${item.id}`);
    this.#items.set(item.id, item);
    return this;
  }

  get(id: string): T {
    const item = this.#items.get(id);
    if (!item) throw new Error(`Id desconocido: ${id}`);
    return item;
  }

  all(): T[] {
    return [...this.#items.values()];
  }
}
