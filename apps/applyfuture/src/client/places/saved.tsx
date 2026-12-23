// The star: universities a student keeps for later.
import { useApp, useErrorText, useT } from '../context';
import { useGet, type Query } from '../data';
import { study } from '../i18n/study';
import { presses } from '../study/presses';
import { toast } from '../ui/float';
import { IconBtn } from '../ui/kit';
import '../css/study.css';

export interface Saved extends Pick<Query<unknown>, 'error' | 'reload'> { /** undefined while loading */ ids: number[] | undefined; /** Kept too, but not shown at the moment. */ away: number; set: (id: number, on: boolean) => void }
const press = presses<number>('/favorites', 'ids');

/** null for staff and visitors, who keep nothing. */
export function useSaved(): Saved | null {
  const { user } = useApp();
  const mine = user?.role === 'student';
  const { data, error, reload } = useGet<{ ids: number[]; away?: number }>(mine ? '/favorites' : null);
  const text = useErrorText();
  const set = (id: number, on: boolean) => void press(id, on, (e) => toast(text(e), { tone: 'bad' }));
  return mine ? { ids: data?.ids, away: data?.away ?? 0, error, reload, set } : null;
}

/** `leaves`: the list is that of the saved ones, the line goes away together with its star. */
export function Star({ id, name, leaves, saved: { ids, set } }: { id: number; name: string; leaves?: boolean; saved: Saved }) {
  const t = useT(study);
  const on = !!ids?.includes(id);
  const flip = () => {
    set(id, !on);
    if (!leaves) return;
    toast(t('star_off', { name }), { action: { label: t('star_back'), run: () => set(id, true) } });
    // The keyboard goes on at the star that has moved up.
    const stars = () => [...document.querySelectorAll<HTMLElement>('.rs-star')];
    const i = stars().indexOf(document.activeElement as HTMLElement);
    if (i >= 0) setTimeout(() => (stars()[i] ?? stars().at(-1))?.focus({ preventScroll: true }));
  };
  return <IconBtn className={`rs-star ${on ? 'on' : ''}`} icon={on ? 'star/fill' : 'star'} label={t('save', { name })} aria-pressed={on} disabled={!ids} onClick={flip} />;
}
