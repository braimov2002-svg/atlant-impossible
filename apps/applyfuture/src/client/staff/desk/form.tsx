// What our staff write down about an application, the same fields in every step and when correcting them.
import { useId, useState } from 'react';
import { flushSync } from 'react-dom';
import { tashkentToday } from '../../../shared/dates';
import type { Country, Lang } from '../../../shared/names';
import type { AppDetail, WorkChange } from '../../../shared/types';
import { msOf } from '../../applications/when';
import { useFmt, useT } from '../../context';
import { desk } from '../../i18n/desk';
import { MomentField } from '../../ui/fields';
import { useUnsaved } from '../../ui/float';
import { DateField, Input, Password, stopAtWrong } from '../../ui/kit';

export type FieldKey = 'number' | 'portal_url' | 'portal_login' | 'portal_password' | 'expected_on' | 'courier' | 'tracking' | 'interview_at' | 'interview_place' | 'offer_until';
export type Form = Record<FieldKey, string>;
export type Bad = Partial<Record<FieldKey, string | false>>;

/** What the server knows; a password is never shown here. */
export const known = (a: AppDetail): Form => ({
  number: a.portal?.number ?? '', portal_url: a.portal?.url ?? '', portal_login: a.portal?.login ?? '', portal_password: '', expected_on: a.expected_on ?? '',
  courier: a.post?.courier ?? '', tracking: a.post?.tracking ?? '', interview_at: a.interview_at ?? '', interview_place: a.interview_place, offer_until: a.offer_until ?? '',
});
/** What differs from any of `before`: from what the server knows, or from what we had put in for the person. */
export const changesOf = (names: FieldKey[], form: Form, ...before: Form[]) =>
  Object.fromEntries(names.filter((k) => before.some((b) => b[k] !== form[k].trim())).map((k) => [k, form[k].trim()])) as WorkChange;

export const isUrl = (v: string) => /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(v);

/** A new day that is already over is nearly always last year's number, and the student could not answer the offer any more. */
export function usePast() {
  const t = useT(desk);
  const said = (over: boolean) => over && t('need_future');
  return (form: Form, first: Form): Bad => {
    const day = (k: 'expected_on' | 'offer_until') => said(!!form[k] && form[k] !== first[k] && form[k] < tashkentToday());
    return { expected_on: day('expected_on'), offer_until: day('offer_until'), interview_at: said(!!form.interview_at && form.interview_at !== first.interview_at && msOf(form.interview_at) < Date.now()) };
  };
}

export function Fields({ names, form, set, bad = {}, hint = {} }: { names: FieldKey[]; form: Form; set: (f: Form) => void; bad?: Bad; hint?: Partial<Record<FieldKey, string>> }) {
  const t = useT(desk);
  return names.map((k) => {
    const o = { label: t(`f_${k}`), hint: hint[k], error: bad[k] || undefined, value: form[k], onChange: (v: string) => set({ ...form, [k]: v }) };
    if (k === 'interview_at') return <MomentField key={k} {...o} />;
    if (k === 'expected_on' || k === 'offer_until') return <DateField key={k} {...o} />;
    if (k === 'portal_password') return <Password key={k} {...o} autoComplete="new-password" />;
    return <Input key={k} {...o} autoComplete="off" spellCheck={false} {...(k === 'portal_url' && { type: 'url', inputMode: 'url' as const, placeholder: 'https://' })} />;
  });
}

/** Where the whole country has one time. */
const ZONES: Record<string, string> = {
  KR: 'Asia/Seoul', JP: 'Asia/Tokyo', CN: 'Asia/Shanghai', MY: 'Asia/Kuala_Lumpur', TR: 'Europe/Istanbul', GB: 'Europe/London', IE: 'Europe/Dublin', LV: 'Europe/Riga', LT: 'Europe/Vilnius', EE: 'Europe/Tallinn',
  FI: 'Europe/Helsinki', RO: 'Europe/Bucharest', BG: 'Europe/Sofia', CY: 'Asia/Nicosia', ...Object.fromEntries(['PL', 'HU', 'CZ', 'SK', 'IT', 'DE', 'AT', 'FR', 'NL', 'BE', 'CH', 'SE'].map((k) => [k, 'Europe/Berlin'])),
};
/** What the clock at the university shows then: a letter gives the hour there, we write it down in Tashkent time. */
export function useTheirClock() {
  const t = useT(desk);
  const f = useFmt();
  return ({ university: { country } }: AppDetail, at: string) => {
    if (!at || !ZONES[country]) return undefined;
    const [day, hour] = new Date(msOf(at)).toLocaleString('sv-SE', { timeZone: ZONES[country], dateStyle: 'short', timeStyle: 'short' }).split(' ');
    return t('h_theirs', { country: f.country(country as Country), when: `${f.day(day)}, ${hour}` });
  };
}

/** The very words the student gets, in the student's own language. */
export function Told({ lang, title, body }: { lang: Lang; title: string; body: string }) {
  const t = useT(desk);
  return <div className="dk-told"><small>{t(`told_${lang}`)}</small><b lang={lang}>{title}</b>{body && <p lang={lang}>{body}</p>}</div>;
}

/** A form in a sheet: its id, whether «save» was pressed too early (only then it complains), and the question before typed words are lost. */
export function useForm(dirty: boolean, onClose: () => void) {
  const id = useId();
  const [early, setEarly] = useState(false);
  const free = useUnsaved(dirty);
  return {
    id, early,
    /** Whether something is missing or wrong; shows it and goes to the first of it. */
    stops: () => {
      flushSync(() => setEarly(true));
      return stopAtWrong(document.getElementById(id)!);
    },
    close: async () => {
      if (await free()) onClose();
    },
  };
}
