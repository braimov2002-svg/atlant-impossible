// One programme: seven sections, each with a line that says what stands in it now.
import { useId, type ReactNode } from 'react';
import type { Program } from '../../../shared/catalog';
import { tashkentToday } from '../../../shared/dates';
import { FIELDS, LEVELS, type Field, type Level, type TeachLang } from '../../../shared/names';
import { useFmt, useT } from '../../context';
import { places } from '../../i18n/places';
import { unis } from '../../i18n/universities';
import { confirm, Menu, toast } from '../../ui/float';
import { Choice, Icon } from '../../ui/kit';
import { Dates } from './dates';
import { moneyOf, nameFor, same, tidy, useDraft, useProgram, type Part } from './draft';
import { At, CurrencyOf, Langs, Line, Money, Names, Num, One, Pick, Words } from './fields';
import { Needs } from './needs';
import { Papers } from './papers';
import { openFor, partOf, useSay, type Section } from './say';

/** A section that opens on a press; closed, it says in one line what it holds. */
function Drawer({ id, title, sum, wrong, children }: { id: Section; title: string; sum: string; wrong: number; children: ReactNode }) {
  const { open, flip } = useDraft();
  const t = useT(unis);
  const body = useId();
  const on = open.includes(id);
  return (
    <section className="un-drawer" data-on={on || undefined}>
      <h3>
        <button type="button" aria-expanded={on} aria-controls={body} onClick={() => flip(id)}>
          <span className="row-main">
            <span className="h3">{title}</span>
            {!on && (wrong ? <span className="field-error"><Icon name="warning-circle/fill" size={18} />{t('fix', { n: wrong })}</span> : <span className="un-sum">{sum || t('empty')}</span>)}
          </span>
          <Icon name="caret-down" size={20} />
        </button>
      </h3>
      {on && <div className="un-drawer-body" id={body}>{children}</div>}
    </section>
  );
}

/** What it is. */
function About({ i }: { i: number }) {
  const t = useT(unis);
  const w = useT(places);
  const f = useFmt();
  const { p, put, at } = useProgram(i);
  // The name follows the level and the language until somebody writes their own.
  const change = (x: { level?: Level; teach?: TeachLang[] }) => {
    const own = p.name.uz && !same(p.name, nameFor(p.level, p.teach[0]));
    put({ ...x, ...(!own && { name: nameFor(x.level ?? p.level, (x.teach ?? p.teach)[0]) }) });
  };
  return (
    <div className="stack g24">
      <One path={`${at}.level`} label={w('level')} value={p.level} onChange={(level) => change({ level })} options={(Object.keys(LEVELS) as Level[]).map((l) => ({ value: l, label: f.level(l) }))} />
      <Langs path={`${at}.teach`} label={w('teach')} hint={t('h_teach')} value={p.teach} onChange={(teach) => change({ teach })} />
      <Words path={`${at}.name`} short label={t('l_pname')} value={p.name} onChange={(name) => put({ name })} />
      <At path={`${at}.fields`}>
        {(error) => <Choice many label={t('l_fields')} hint={t('h_fields')} error={error} value={p.fields} onChange={(fields) => put({ fields })} options={(Object.keys(FIELDS) as Field[]).map((x) => ({ value: x, label: f.field(x) }))} />}
      </At>
      <Names path={`${at}.majors`} label={t('l_majors')} hint={t('h_majors')} value={p.majors ?? []} onChange={(majors) => put({ majors })} />
      <div className="cols"><Num path={`${at}.months`} optional label={t('l_months')} unit={t('u_months')} value={p.months} onChange={(months) => put({ months })} /></div>
    </div>
  );
}

type Price = NonNullable<Program['tuition']>;
function Costs({ i }: { i: number }) {
  const t = useT(unis);
  const w = useT(places);
  const { u } = useDraft();
  const { p, put, at } = useProgram(i);
  // Any part of a price may be typed first.
  const now = p.tuition ?? ({ min: null, max: null, currency: moneyOf(u.country), per: '' } as unknown as Price);
  const change = (x: Partial<Price>) => put({ tuition: { ...now, ...x } });
  const year = Number(tashkentToday().slice(0, 4));
  const years = [...new Set([...(now.year ? [now.year] : []), year - 1, year, year + 1, year + 2])].sort();
  return (
    <div className="stack g24">
      <div className="un-price">
        <Num path={`${at}.tuition`} label={t('l_min')} hint={t('h_min')} value={now.min} onChange={(min) => change({ min: min as number })} />
        <Num path={`${at}.tuition.max`} label={t('l_max')} hint={t('h_max')} value={now.max} onChange={(max) => change({ max: max as number })} />
        <CurrencyOf path={`${at}.tuition`} value={now.currency} onChange={(currency) => change({ currency })} />
      </div>
      <div className="cols">
        <Pick path={`${at}.tuition.per`} label={t('l_per')} value={now.per} onChange={(per) => change({ per: per as Price['per'] })} options={(['semester', 'year', 'term', 'total'] as const).map((x) => ({ value: x, label: t(`per_${x}_one`) }))} />
        <Pick path={`${at}.tuition.year`} optional empty={t('must_none')} label={t('l_price_year')} value={String(now.year ?? '')} onChange={(year) => change({ year: Number(year) || undefined })} options={years.map((y) => ({ value: String(y), label: String(y) }))} />
      </div>
      <Money path={`${at}.fee`} label={w('fee')} hint={t('h_free')} value={p.fee} onChange={(fee) => put({ fee })} />
      <Money path={`${at}.funds`} label={w('funds')} hint={t('h_funds')} value={p.funds} onChange={(funds) => put({ funds })} />
      <Words path={`${at}.scholarship`} label={w('scholarship')} optional value={p.scholarship} onChange={(scholarship) => put({ scholarship })} />
    </div>
  );
}

function Sending({ i }: { i: number }) {
  const t = useT(unis);
  const w = useT(places);
  const { p, put, at } = useProgram(i);
  return (
    <div className="stack g24">
      <One
        path={`${at}.method`} label={t('l_method')} hint={p.method === 'national' ? t('h_national') : undefined} value={p.method} onChange={(method) => put({ method })}
        options={[...(['portal', 'national', 'email', 'post'] as const).map((x) => ({ value: x, label: t(`m_${x}`) })), { value: '' as const, label: t('must_none') }]}
      />
      <Line path={`${at}.apply_url`} label={t('l_form')} hint={t('h_form')} type="url" inputMode="url" placeholder="https://" optional value={p.apply_url} onChange={(apply_url) => put({ apply_url })} />
      <One
        path={`${at}.interview`} label={w('interview')} value={p.interview} onChange={(interview) => put({ interview })}
        options={[...(['yes', 'maybe', 'no'] as const).map((x) => ({ value: x, label: t(`int_${x}`) })), { value: '' as const, label: t('must_none') }]}
      />
    </div>
  );
}

function Remarks({ i }: { i: number }) {
  const t = useT(unis);
  const { p, put, at } = useProgram(i);
  return (
    <div className="stack g24">
      <Words path={`${at}.notes`} label={t('l_notes')} optional hint={t('h_notes')} value={p.notes} onChange={(notes) => put({ notes })} />
      <One
        path={`${at}.confidence`} label={t('l_confidence')} hint={p.confidence === 'secondary' ? t('h_secondary') : undefined} value={p.confidence} onChange={(confidence) => put({ confidence })}
        options={(['official', 'secondary'] as const).map((x) => ({ value: x, label: t(`conf_${x}`) }))}
      />
    </div>
  );
}

/** Copy, move, delete; `show` opens another part of the page. */
export function ProgramMenu({ i, show }: { i: number; show: (part: Part) => void }) {
  const t = useT(unis);
  const f = useFmt();
  const { u, set, flip, cut } = useDraft();
  const { p } = useProgram(i);
  const move = (to: number) => {
    cut('programs');
    set((d) => {
      const list = d.programs.filter((_, k) => k !== i);
      list.splice(to, 0, d.programs[i]);
      return { ...d, programs: list };
    });
    show(to);
  };
  const copy = () => {
    cut('programs');
    set((d) => ({ ...d, programs: [...d.programs.slice(0, i + 1), { ...structuredClone(d.programs[i]), code: '' }, ...d.programs.slice(i + 1)] }));
    show(i + 1);
    flip('about', true);
    toast(t('p_copied'));
  };
  const remove = async () => {
    if (!(await confirm({ title: t('p_remove_ask', { name: f.text(p.name) || t('no_name') }), text: p.code ? t('p_remove_text') : undefined, yes: t('remove'), danger: true }))) return;
    cut('programs');
    set((d) => ({ ...d, programs: d.programs.filter((_, k) => k !== i) }));
    show(i > 0 ? i - 1 : u.programs.length > 1 ? 0 : 'general');
  };
  return (
    <Menu
      label={t('program_actions')}
      items={[
        { label: t('p_copy'), icon: 'copy', run: copy },
        i > 0 && { label: t('p_up'), icon: 'caret-up', run: () => move(i - 1) },
        i < u.programs.length - 1 && { label: t('p_down'), icon: 'caret-down', run: () => move(i + 1) },
        { label: t('p_remove'), icon: 'trash', bad: true, run: () => void remove() },
      ]}
    />
  );
}

export function ProgramForm({ i }: { i: number }) {
  const t = useT(unis);
  const w = useT(places);
  const say = useSay();
  const { u, problems, errorAt } = useDraft();
  const sum = say.sum(tidy(u).programs[i]);
  const wrong = (id: Section) => problems.filter((x) => partOf(x.path) === i && openFor(x.path)[0] === id && errorAt(x.path)).length;
  const drawer = (id: Section, title: string, inside: ReactNode) => <Drawer id={id} title={title} sum={sum[id]} wrong={wrong(id)}>{inside}</Drawer>;
  return (
    <div className="un-drawers">
      {drawer('about', t('s_about'), <About i={i} />)}
      {drawer('needs', w('needs'), <Needs i={i} />)}
      {drawer('costs', w('costs'), <Costs i={i} />)}
      {drawer('papers', w('papers'), <Papers i={i} />)}
      {drawer('dates', w('dates'), <Dates i={i} />)}
      {drawer('sending', w('method'), <Sending i={i} />)}
      {drawer('words', t('s_words'), <Remarks i={i} />)}
    </div>
  );
}
