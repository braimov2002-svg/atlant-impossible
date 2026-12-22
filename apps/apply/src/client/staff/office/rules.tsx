// The numbers the app reckons with. Each one has a sentence next to it that says what it does.
import { useState, type FormEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { addDays, addWorkDays, tashkentToday } from '../../../shared/dates';
import { DEFAULT_RULES, type Rules } from '../../../shared/match';
import type { Settings } from '../../../shared/types';
import { api } from '../../api';
import { useFmt, useT } from '../../context';
import { invalidate, put, useAction } from '../../data';
import { agency } from '../../i18n/office';
import { Group } from '../../profile/group';
import { NumberField } from '../../ui/fields';
import { confirm, toast } from '../../ui/float';
import { Banner, Btn, Estimate, Signal, stopAtWrong } from '../../ui/kit';
import { Steps } from '../../ui/line';
import { SETTINGS } from './contacts';
import { Dock } from './dock';

type Key = keyof Rules;
/** As the server takes them. */
const RANGE: Record<Key, [min: number, max: number]> = { near_pct: [0, 30], safe_rate: [50, 100], safe_count: [1, 50], check_days: [0, 20], portal_days: [0, 20], post_days: [0, 30] };
const KEYS = Object.keys(RANGE) as Key[];
const DAYS: Key[] = ['check_days', 'portal_days', 'post_days'];
const fits = (k: Key, v: number | null): v is number => v !== null && Number.isInteger(v) && v >= RANGE[k][0] && v <= RANGE[k][1];

export function RulesPart({ kept }: { kept: Rules }) {
  const t = useT(agency);
  const f = useFmt();
  const { busy, error, run, clear } = useAction();
  const [own, setOwn] = useState<Partial<Record<Key, number | null>>>({});
  const [tried, setTried] = useState(false);
  const typed: Record<Key, number | null> = { ...kept, ...own };
  const changed = KEYS.filter((k) => typed[k] !== kept[k]);
  // The sentences go on with the last number that makes sense.
  const r = Object.fromEntries(KEYS.map((k) => [k, fits(k, typed[k]) ? typed[k] : kept[k]])) as unknown as Rules;
  const undo = () => {
    clear();
    setOwn({});
    setTried(false);
  };
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    flushSync(() => setTried(true));
    if (stopAtWrong(form)) return;
    if (changed.some((k) => DAYS.includes(k)) && !(await confirm({ title: t('r_ask'), text: t('r_ask_text'), yes: t('r_ask_yes') }))) return;
    void run(async () => {
      put(SETTINGS, await api<Settings>('PUT', SETTINGS, { rules: Object.fromEntries(changed.map((k) => [k, typed[k]])) }));
      undo();
      toast(t('saved'));
      invalidate('/catalog', '/applications', '/staff');
    });
  };
  const field = (k: Key, label: string, unit: string) => (
    <NumberField
      whole label={label} unit={unit} value={typed[k]} onChange={(v) => { if (error) clear(); setOwn({ ...own, [k]: v }); }}
      error={tried && !fits(k, typed[k]) && t('range', { min: RANGE[k][0], max: RANGE[k][1] })}
    />
  );
  const today = tashkentToday();
  /** What has to be done by a day, or on the same one. */
  const by = (key: 'r_check_ex' | 'r_portal_ex' | 'r_post_ex', days: number, day: string) => (days ? t(key, { day: f.day(day) }) : t(`${key}_0`));

  // An invented closing day, far enough away for a whole application.
  const [year, month] = today.split('-').map(Number);
  const close = `${month < 3 ? year : year + 1}-03-31`;
  const out = addDays(close, -r.post_days);
  const checked = addWorkDays(out, -r.portal_days);
  const until = (day: string) => t('r_line_by', { day: f.day(day) });

  // The least that fulfils the rule, counted the way shared/match.ts does.
  const need = Array.from({ length: r.safe_count + 1 }, (_, n) => n).find((n) => (n / r.safe_count) * 100 >= r.safe_rate) ?? r.safe_count;
  return (
    <form className="stack g24" noValidate onSubmit={(e) => void send(e)}>
      <Banner tone="warn" title={t('r_warn')}>{t('r_warn_text')}</Banner>
      <div>
        <Group title={t('r_near')} text={t('r_near_text')}>
          <Rule eg={<><Signal verdict="hard" /><p>{r.near_pct ? t('r_near_ex', { to: 70 + r.near_pct }) : t('r_near_ex_0')}</p></>}>
            {field('near_pct', t('r_near_label'), '%')}
          </Rule>
        </Group>
        <Group title={t('r_safe')} text={t('r_safe_text')}>
          <Rule eg={<><Signal verdict="safe" /><p>{t('r_safe_ex', { count: r.safe_count, need })}</p><p className="muted">{t('r_safe_more')}</p></>}>
            {field('safe_rate', t('r_rate_label'), '%')}
            {field('safe_count', t('r_count_label'), t('r_answers', { n: r.safe_count }))}
          </Rule>
          <Estimate />
        </Group>
        <Group title={t('r_days')} text={t('r_days_text')}>
          <Rule eg={<p>{by('r_check_ex', r.check_days, addWorkDays(today, r.check_days))}</p>}>{field('check_days', t('r_check'), t('u_work', { n: r.check_days }))}</Rule>
          <Rule eg={<p>{by('r_portal_ex', r.portal_days, addWorkDays(today, r.portal_days))}</p>}>{field('portal_days', t('r_portal'), t('u_work', { n: r.portal_days }))}</Rule>
          <Rule eg={<p>{by('r_post_ex', r.post_days, addDays(today, r.post_days))}</p>}>{field('post_days', t('r_post'), t('u_days', { n: r.post_days }))}</Rule>
          <div className="stack g12 of-line">
            <h3 className="h3">{t('r_line', { day: f.day(close) })}</h3>
            <Steps
              label={t('r_line', { day: f.day(close) })}
              steps={[
                { title: t('r_line_send'), text: until(addWorkDays(checked, -r.check_days)), state: 'done' },
                { title: t('r_line_check'), text: until(checked), state: 'done' },
                { title: t('r_line_submit'), text: until(out), state: 'done' },
                { title: t('r_line_close'), text: f.day(close), state: 'now' },
              ]}
            />
            <p className="small muted">{t('r_line_note')}</p>
          </div>
        </Group>
      </div>
      {KEYS.some((k) => typed[k] !== DEFAULT_RULES[k]) && <div><Btn kind="line" size="s" icon="arrow-clockwise" onClick={() => { clear(); setOwn(DEFAULT_RULES); }}>{t('r_reset')}</Btn></div>}
      <Dock dirty={changed.length > 0} busy={busy} error={error} onUndo={undo} />
    </form>
  );
}

/** The numbers on one side, what comes of them on the other. */
const Rule = ({ eg, children }: { eg: ReactNode; children: ReactNode }) => (
  <div className="of-rule"><div className="stack g20">{children}</div><div className="of-eg">{eg}</div></div>
);
