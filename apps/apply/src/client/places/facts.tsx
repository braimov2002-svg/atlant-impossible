// What stays the same whoever asks: money, dates, how the application goes in, the sources.
import type { Program, Source } from '../../shared/catalog';
import { needsOf } from '../../shared/checklist';
import { tashkentToday } from '../../shared/dates';
import { yearlyUsd, type Evaluation } from '../../shared/match';
import type { Currency } from '../../shared/names';
import type { Profile } from '../../shared/profile';
import type { Catalog, CatalogUniversity } from '../../shared/types';
import { useApp, useFmt, useT } from '../context';
import { places } from '../i18n/places';
import { Facts, Fold, Icon, Section } from '../ui/kit';
import { Steps } from '../ui/line';
import { shut } from './wish';
import { isShort, whole } from './words';

/** Short words stand on the page, long ones open on a press. */
export function Words({ title, text }: { title: string; text: string }) {
  return text.length > 280 ? <Fold title={title}><p className="prose">{text}</p></Fold> : <div className="prose"><p><b>{title}</b></p><p>{text}</p></div>;
}

export function Costs({ program: p, catalog }: { program: Program; catalog: Catalog }) {
  const t = useT(places);
  const f = useFmt();
  const both = (min: number, max: number, cur: Currency) => {
    const usd = cur === 'USD' ? null : yearlyUsd({ min, max, currency: cur, per: 'year' }, null, catalog.rates);
    return usd ? <>≈&nbsp;{f.range(usd.min, usd.max, 'USD')}<br /><small>{f.range(min, max, cur)}</small></> : f.range(min, max, cur);
  };
  const one = (x: { amount: number; currency: Currency } | null | undefined) => (!x ? unknown : x.amount ? both(x.amount, x.amount, x.currency) : t('none_free'));
  const unknown = <span className="muted">{t('unknown')}</span>;
  const { tuition } = p;
  const year = tuition && yearlyUsd(tuition, p.months, { [tuition.currency]: 1 });
  const foreign = [tuition && { amount: tuition.max, currency: tuition.currency }, p.fee, p.funds].some((x) => x && x.amount > 0 && x.currency !== 'USD');
  return (
    <Section title={t('costs')}>
      <Facts
        items={[
          [t(isShort(p) ? 'tuition_all' : 'tuition'), !tuition || !year ? unknown : !tuition.max ? t('none_free') : <>{both(year.min, year.max, tuition.currency)}{tuition.per !== 'year' && !isShort(p) && <><br /><small>{f.range(tuition.min, tuition.max, tuition.currency)} {whole(t(`per_${tuition.per}`))}</small></>}</>],
          [t('fee'), one(p.fee)],
          [t('funds'), one(p.funds)],
        ]}
      />
      {foreign && <p className="small muted">{t('rate_day', { day: f.day(catalog.rates_on) })}</p>}
    </Section>
  );
}

export function How({ program: p, profile }: { program: Program; profile: Profile }) {
  const { user } = useApp();
  const t = useT(places);
  const f = useFmt();
  const unknown = <span className="muted">{t('unknown')}</span>;
  const needs = needsOf(p, profile);
  const originals = needs.filter((n) => n.original).length;
  return (
    <Section title={t('how')}>
      <Facts
        items={[
          [t('method'), p.method ? t(`m_${p.method}`) : unknown],
          [t('originals'), originals ? t('originals_yes', { n: originals }) : needs.some((n) => n.after) ? t('originals_after') : p.docs.length ? t('originals_no') : unknown],
          [t('interview'), p.interview ? t(`i_${p.interview}`) : unknown],
          // Our staff go there to fill it in.
          [t('form'), user && user.role !== 'student' && p.apply_url && <a className="link" href={p.apply_url} target="_blank" rel="noreferrer">{new URL(p.apply_url).hostname}</a>],
        ]}
      />
    </Section>
  );
}

export function Dates({ program: p, ev }: { program: Program; ev: Evaluation }) {
  const t = useT(places);
  const f = useFmt();
  const { intake: i, sendBy } = ev;
  const today = tashkentToday();
  // Nobody can get on a round that is over, or that begins too early for them: its stations are of no use, only when it was.
  if (!i || shut(ev)) return <Section title={t('dates')}><p className="prose">{t('no_dates')}{i?.open && i.close && i.close < today && i.sure && ` ${t('last_dates', { from: f.day(i.open), day: f.day(i.close) })}`}</p></Section>;
  const say = (d: string | null | undefined) => (d ? (i.sure ? f.day(d) : t('about', { day: f.day(d) })) : t('unknown'));
  const planned: [title: string, day: string | null | undefined, text?: string][] = [
    ...(i.open ? [[t('d_open'), i.open] as [string, string]] : []),
    // Counted back from the closing day, so no more certain than that.
    ...(sendBy ? [[t('d_send'), sendBy] as [string, string]] : []),
    [t(i.soft ? 'd_soft' : 'd_close'), i.close],
    ...(i.docs_by ? [[t('d_docs'), i.docs_by] as [string, string]] : []),
    [t('d_result'), i.result, i.result || !p.result_weeks ? undefined : t('d_weeks', { n: p.result_weeks })],
    [t('d_start'), i.start ?? `${i.term}-01`, i.start ? undefined : f.term(i.term)],
  ];
  // Some universities answer before the papers have to arrive. A day nobody has told us stays where it usually is.
  let at = '';
  const stops = planned.map(([title, day, text]) => ({ title, text: text ?? say(day), past: !!day && day < today, at: (at = day ?? at) })).sort((a, b) => a.at.localeCompare(b.at));
  const next = stops.findIndex((s) => !s.past);
  return (
    <Section title={t('dates')}>
      <Steps label={t('dates')} steps={stops.map(({ title, text, past }, n) => ({ title, text, state: past ? 'done' : n === next ? 'now' : 'next' }))} />
    </Section>
  );
}

const FEW = 4;
export function Sources({ u, program }: { u: CatalogUniversity; program?: Program }) {
  const t = useT(places);
  const f = useFmt();
  const list = (some: Source[]) => (
    <ul className="pl-sources">
      {some.map((s) => (
        <li key={s.url}><Icon name="arrow-up-right" size={18} /><span><a className="link" href={s.url} target="_blank" rel="noreferrer">{s.title}</a>{!s.official && <small> ({t('not_official')})</small>}</span></li>
      ))}
    </ul>
  );
  // The university's own pages first.
  const all = [...u.sources].sort((a, b) => Number(b.official) - Number(a.official));
  const more = all.length > FEW + 1 ? all.slice(FEW) : [];
  return (
    <Section title={t('sources')}>
      <div className="stack g8">
        <p>{t(u.checked_by === 'staff' ? 'by_staff' : 'by_nobody', { day: f.day(u.checked_at) })}</p>
        {program?.confidence === 'secondary' && <p>{t('second_hand')}</p>}
        {list(more.length ? all.slice(0, FEW) : all)}
        {more.length > 0 && <Fold title={t('sources_all', { n: more.length })}>{list(more)}</Fold>}
      </div>
    </Section>
  );
}
