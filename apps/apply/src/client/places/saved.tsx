// The star: universities a student keeps for later.
import { api } from '../api';
import { useApp, useErrorText, useT } from '../context';
import { invalidate, put, useGet, type Query } from '../data';
import { places } from '../i18n/places';
import { toast } from '../ui/float';
import { IconBtn } from '../ui/kit';

export interface Saved extends Pick<Query<unknown>, 'error' | 'reload'> { /** undefined while loading */ ids: number[] | undefined; set: (id: number, on: boolean) => void }
/** Presses go out one after another: the last one must win. */
let queue: Promise<unknown> = Promise.resolve();
/** What the server knows of the stars that are on their way to it. */
const kept = new Map<number, boolean>();

/** null for staff and visitors, who keep nothing. */
export function useSaved(): Saved | null {
  const { user } = useApp();
  const mine = user?.role === 'student';
  const { data, error, reload } = useGet<{ ids: number[] }>(mine ? '/favorites' : null);
  const text = useErrorText();
  const set = (id: number, on: boolean) => {
    const show = (is: boolean) => put<{ ids: number[] }>('/favorites', (old) => ({ ids: [...(old?.ids ?? []).filter((x) => x !== id), ...(is ? [id] : [])] }));
    if (!kept.has(id)) kept.set(id, !on);
    show(on);
    const mine = queue.then(() => api(on ? 'PUT' : 'DELETE', `/favorites/${id}`)).then(() => void kept.set(id, on), (e) => {
      // Without a connection nothing can be read again either: the star goes back by itself.
      show(kept.get(id)!);
      toast(text(e), { tone: 'bad' });
      invalidate('/favorites');
    }).finally(() => queue === mine && kept.clear());
    queue = mine;
  };
  return mine ? { ids: data?.ids, error, reload, set } : null;
}

/** `leaves`: the list is that of the saved ones, the line goes away together with its star. */
export function Star({ id, name, leaves, saved: { ids, set } }: { id: number; name: string; leaves?: boolean; saved: Saved }) {
  const t = useT(places);
  const on = !!ids?.includes(id);
  const press = () => {
    set(id, !on);
    if (!leaves) return;
    toast(t('star_off', { name }), { action: { label: t('star_back'), run: () => set(id, true) } });
    // The keyboard goes on at the star that has moved up.
    const stars = () => [...document.querySelectorAll<HTMLElement>('.pl-star')];
    const i = stars().indexOf(document.activeElement as HTMLElement);
    if (i >= 0) setTimeout(() => (stars()[i] ?? stars().at(-1))?.focus({ preventScroll: true }));
  };
  return <IconBtn className={`pl-star ${on ? 'on' : ''}`} icon={on ? 'star/fill' : 'star'} label={t('save', { name })} aria-pressed={on} disabled={!ids} onClick={press} />;
}
