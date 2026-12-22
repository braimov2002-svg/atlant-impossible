// What students see of the agency. Beside the form stands the same thing as they will see it.
import { useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { weekdayNames } from '../../../shared/notify';
import { cleanPhone } from '../../../shared/profile';
import type { Org, Settings, TeamMember } from '../../../shared/types';
import { Contacts } from '../../account/contacts';
import { wrongEmail } from '../../account/form';
import { api, ApiError } from '../../api';
import { Ctx, useApp, useErrorText, useFmt, useT } from '../../context';
import { put, useAction, useGet } from '../../data';
import { agency } from '../../i18n/office';
import { toast } from '../../ui/float';
import { Choice, Icon, Input, Row, Rows, Select, stopAtWrong } from '../../ui/kit';
import { Dock } from './dock';

export const SETTINGS = '/admin/settings';

type Typed = Record<'name' | 'phone' | 'telegram' | 'email' | 'address' | 'from' | 'to', string> & { days: string[] };
/** As the server keeps it. */
const clean = (x: Typed): Org => ({
  name: x.name.trim(), phone: cleanPhone(x.phone), telegram: x.telegram.trim().replace(/^(https?:\/\/)?(t\.me\/)?@?/i, '').replace(/\/$/, ''), email: x.email.trim(), address: x.address.trim(),
  hours: x.days.length ? { days: x.days.map(Number).sort(), from: x.from, to: x.to } : null,
});
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const HALF_HOURS = Array.from({ length: 35 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

export function ContactsPart({ kept }: { kept: Org }) {
  const t = useT(agency);
  const f = useFmt();
  const say = useErrorText();
  const { lang, reload } = useApp();
  const { busy, error, run, clear } = useAction();
  const [own, setOwn] = useState<Partial<Typed>>({});
  const [tried, setTried] = useState(false);
  const before: Typed = { ...kept, phone: f.phone(kept.phone), days: kept.hours?.days.map(String) ?? [], from: kept.hours?.from ?? '09:00', to: kept.hours?.to ?? '18:00' };
  const typed = { ...before, ...own };
  const [was, now] = [clean(before), clean(typed)];
  const changed = Object.fromEntries(Object.entries(now).filter(([k, v]) => !same(v, was[k as keyof Org])));
  const dirty = Object.keys(changed).length > 0;
  const wrong = {
    name: !now.name && t('c_name_none'),
    phone: !!now.phone && !(now.phone.startsWith('+998') ? /^\+998\d{9}$/ : /^\+\d{8,15}$/).test(now.phone) && t('c_phone_bad'),
    telegram: !!now.telegram && !/^\w{4,32}$/.test(now.telegram) && t('c_telegram_bad'),
    email: !!now.email && !!wrongEmail(now.email) && say(new ApiError('invalid:email', 400)),
    hours: !!now.hours && now.hours.from >= now.hours.to && t('h_bad'),
  };
  const edit = (x: Partial<Typed>) => {
    if (error) clear();
    setOwn({ ...own, ...x });
  };
  const undo = () => {
    clear();
    setOwn({});
    setTried(false);
  };
  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    flushSync(() => setTried(true));
    if (stopAtWrong(form)) return;
    void run(async () => {
      put(SETTINGS, await api<Settings>('PUT', SETTINGS, { org: changed }));
      undo();
      toast(t('saved'));
      await reload();
    });
  };
  const field = (key: 'name' | 'phone' | 'telegram' | 'email' | 'address') => ({
    value: typed[key], onChange: (v: string) => edit({ [key]: v }), maxLength: { name: 60, phone: 30, telegram: 60, email: 100, address: 200 }[key], error: tried && key !== 'address' && wrong[key],
  });
  const clock = (key: 'from' | 'to') => ({
    value: typed[key], onChange: (v: string) => edit({ [key]: v }), empty: false as const,
    // A time kept from elsewhere may lie between the half hours.
    options: [...new Set([...HALF_HOURS, before[key]])].sort().map((value) => ({ value, label: value.replace(/^0/, '') })),
  });
  return (
    <div className="with-aside">
      <div className="stack g32">
        <form className="stack g32 of-form" noValidate onSubmit={send}>
          <section className="stack g20">
            <div className="of-lead"><div><h2 className="h2">{t('c_title')}</h2><p className="muted">{t('c_text')}</p></div></div>
            <div className="of-cols">
              <div className="whole"><Input label={t('c_name')} hint={t('c_name_hint')} autoComplete="organization" {...field('name')} /></div>
              <Input label={t('c_phone')} hint={t('c_phone_hint')} type="tel" inputMode="tel" autoComplete="off" {...field('phone')} />
              <Input label="Telegram" hint={t('c_telegram_hint')} autoComplete="off" autoCapitalize="none" spellCheck={false} {...field('telegram')} />
              <Input label={t('c_email')} type="email" autoComplete="off" autoCapitalize="none" spellCheck={false} {...field('email')} />
              <Input label={t('c_address')} hint={t('c_address_hint')} autoComplete="off" {...field('address')} />
            </div>
          </section>
          <section className="stack g20">
            <div className="of-lead"><div><h2 className="h2">{t('h_title')}</h2><p className="muted">{t('h_text')}</p></div></div>
            <div className="of-days">
              <Choice
                many label={t('h_days')} value={typed.days} onChange={(days) => edit({ days })} hint={!now.hours && t('h_none')}
                options={t('h_short').split(' ').map((short, i) => ({ value: String(i + 1), label: <><span aria-hidden="true">{short}</span><span className="sr">{weekdayNames(lang)[i]}</span></> }))}
              />
            </div>
            {now.hours && (
              <div className="of-clock">
                <Select label={t('h_from')} {...clock('from')} />
                <Select label={t('h_to')} {...clock('to')} error={tried && wrong.hours} />
              </div>
            )}
          </section>
          <Dock dirty={dirty} busy={busy} error={error} onUndo={undo} />
        </form>
        {!dirty && (kept.phone || kept.telegram || kept.email) && <Next />}
      </div>
      <aside className="aside stack g20">
        <Seen org={{ ...now, phone: wrong.phone ? '' : now.phone, telegram: wrong.telegram ? '' : now.telegram, email: wrong.email ? '' : now.email, hours: wrong.hours ? null : now.hours }} />
      </aside>
    </div>
  );
}

/** On the first day: who else works here. */
function Next() {
  const t = useT(agency);
  const list = useGet<{ team: TeamMember[] }>('/admin/team').data?.team;
  return list?.length === 1 ? <Rows><Row to="/staff/team" lead={<Icon name="user-plus" size={26} />} title={t('next_team')} sub={t('next_team_sub')} /></Rows> : null;
}

/** The two places where the details stand, with what is in the form at this moment. The links work: one can try them. */
function Seen({ org }: { org: Org }) {
  const app = useApp();
  const t = useT(agency);
  const f = useFmt();
  const reach = org.phone || org.telegram || org.email;
  return (
    <Ctx.Provider value={{ ...app, org }}>
      <div><h2 className="h2">{t('s_title')}</h2><p className="small muted">{t(reach ? 's_try' : 's_empty')}</p></div>
      {reach && (
        <>
          <section className="of-seen"><h3 className="small">{t('s_messages')}</h3><Contacts /></section>
          <section className="of-seen">
            <h3 className="small">{t('s_foot')}</h3>
            <p className="of-foot">
              {org.name && <b>{org.name}</b>}
              {org.phone && <a href={`tel:${org.phone}`}>{f.phone(org.phone)}</a>}
              {org.telegram && <a href={`https://t.me/${org.telegram}`} target="_blank" rel="noreferrer">@{org.telegram}</a>}
              {org.email && <a href={`mailto:${org.email}`}>{org.email}</a>}
              {org.address && <span className="muted">{org.address}</span>}
            </p>
          </section>
        </>
      )}
    </Ctx.Provider>
  );
}
