// What one press switches on and off – a star, a country one wants to hear about. It shows at once; the presses go out
// one after another, for the last one must win; and what did not reach the server goes back.
import { api } from '../api';
import { invalidate, put } from '../data';

/** `list` is where the switched-on ones are read, under the name `key`; each has its own address below it. */
export function presses<K extends string | number>(list: string, key: string) {
  let queue: Promise<unknown> = Promise.resolve();
  /** What the server knows of those that are on their way to it. */
  const kept = new Map<K, boolean>();
  const show = (id: K, on: boolean) => put<Record<string, K[]>>(list, (old) => ({ ...old, [key]: [...(old?.[key] ?? []).filter((x) => x !== id), ...(on ? [id] : [])] }));
  /** Answers whether it has arrived. */
  return (id: K, on: boolean, failed: (e: unknown) => void): Promise<boolean> => {
    if (!kept.has(id)) kept.set(id, !on);
    show(id, on);
    const mine = queue
      .then(() => api(on ? 'PUT' : 'DELETE', `${list}/${id}`))
      .then(() => (kept.set(id, on), true), (e) => {
        // Without a connection nothing can be read again either: it goes back by itself.
        show(id, kept.get(id)!);
        failed(e);
        invalidate(list);
        return false;
      })
      .finally(() => queue === mine && kept.clear());
    queue = mine;
    return mine;
  };
}
