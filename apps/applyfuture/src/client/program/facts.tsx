// What it is: the line under the title, the programme in names and numbers, and where all of it is written.
import type { ReactNode } from 'react';
import { isStale, type Program, type Proof, type University } from '../../shared/catalog';
import type { CatalogUniversity } from '../../shared/types';
import { useFmt, useT } from '../context';
import { program as words } from '../i18n/program';
import { Link } from '../router';
import { useSay } from '../say';
import { Origin } from '../ui/checks';
import { Facts, Flag, Fold, Icon, Skeleton, Tag } from '../ui/kit';
import { Tile } from '../ui/tile';
import { Part, useNarrow } from './part';

/** The language of a country, in which its own words are read aloud. */
const spoken = (country: string) => new Intl.Locale(`und-${country}`).maximize().language;
/** Every second piece of a title split by it is in letters of another kind than ours: "tuition (등록금 및 장학금)". */
const OTHER_LETTERS = /((?:[^\p{sc=Latin}\p{sc=Cyrillic}\p{sc=Common}]\p{sc=Common}*)*[^\p{sc=Latin}\p{sc=Cyrillic}\p{sc=Common}])/u;

/** "Private college" */
function useKind() {
  const t = useT(words);
  return (u: Pick<University, 'kind' | 'type'>) => t(u.kind ? `i_${u.kind}_${u.type}` : `i_${u.type}`);
}

/** Which institution it is, of what kind and where. `link`: on the card of a programme its name leads to its own page. */
export function Identity({ u, link }: { u: CatalogUniversity; link?: boolean }) {
  const t = useT(words);
  const f = useFmt();
  const kind = useKind();
  const local = u.name_local && u.name_local.toLowerCase() !== u.name.toLowerCase() ? u.name_local : '';
  return (
    <div className="pg-id">
      <Tile word={u.slug} size={link ? 56 : 72} />
      <div className="pg-id-text">
        {link ? <Link className="pg-uni" to={`/u/${u.slug}`}>{u.name}</Link> : local && <p className="h3" lang={spoken(u.country)}>{local}</p>}
        <p>{kind(u)}</p>
        <p className="pg-where"><Flag country={u.country} />{u.city}, {f.country(u.country)}</p>
        {u.demo && <p className="pg-demo"><Tag>DEMO</Tag> <span className="small">{t('demo')}</span></p>}
      </div>
    </div>
  );
}

/** Both pages in outline, while they load. `panel`: the answer of a programme stands in a frame. */
export const Outline = ({ panel }: { panel?: boolean }) => (
  <div className="pg">
    <Skeleton rows={1} />
    <div className="pg-frame" aria-hidden="true">
      <div className="pg-side">{panel ? <span className="skeleton box" /> : <Skeleton lines={5} />}</div>
      <div className="pg-main"><Skeleton lines={9} /></div>
    </div>
  </div>
);

/** Who has recognised it, until when, and where that is written. */
function Recognition({ u, today }: { u: University; today: string }) {
  const t = useT(words);
  const f = useFmt();
  const list = u.accreditations.filter((a) => !a.until || a.until >= today);
  if (!list.length) return <>{t('acc_none', { day: f.day(today) })}</>;
  return (
    <span className="pg-lines">
      {list.map((a, i) => (
        <span key={i} className="pg-value">
          <span>{a.body}</span>
          {(a.until || a.number) && (
            <small>{f.upper([a.until && (a.from ? t('acc_span', { from: f.day(a.from), day: f.day(a.until) }) : t('acc_until', { day: f.day(a.until) })), a.number && t('acc_number', { x: a.number })].filter(Boolean).join(', '))}</small>
          )}
          {a.note && <small>{f.text(a.note)}</small>}
          <Origin proof={a.proof} sources={u.sources} />
        </span>
      ))}
    </span>
  );
}

/** The institution in names and numbers. */
export function useInstitution(u: CatalogUniversity, today: string): [ReactNode, ReactNode][] {
  const t = useT(words);
  return [
    [t('f_accreditation'), <Recognition u={u} today={today} />],
    [t('f_rank'), !!u.qs_rank && (
      <span className="pg-value">
        <span>{t('rank', { n: u.qs_rank })}</span>
        {u.qs_url && <Out href={u.qs_url}>{t('rank_open')}</Out>}
      </span>
    )],
  ];
}
/** A page outside the app, as the pages of the sources look. */
export const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <span className="origin"><a href={href} target="_blank" rel="noreferrer">{children}<Icon name="arrow-up-right" size={14} /></a></span>
);

/** How long: a year and a half or longer in years, a shorter course in months. */
function useLength() {
  const t = useT(words);
  const f = useFmt();
  return (n: number | null | undefined) => (!n ? '' : n % 12 === 0 ? t('years', { n: n / 12 }) : n % 6 === 0 && n > 12 ? t('years_half', { n: f.num(n / 12, 1) }) : t('months', { n }));
}

/** Names in one row: only the first begins with a capital, unless it is an abbreviation. */
const inRow = (names: string[]) => names.map((x, i) => (i && /^\p{Lu}\p{Ll}/u.test(x) ? x[0].toLowerCase() + x.slice(1) : x)).join(', ');

/** Many names are opened by a press. */
function Majors({ list }: { list: string[] }) {
  const t = useT(words);
  if (list.length <= 8) return <>{list.join(', ')}</>;
  return <span className="pg-majors">{list.slice(0, 5).join(', ')}<Fold title={t('majors_more', { n: list.length - 5 })}>{list.slice(5).join(', ')}</Fold></span>;
}

export function About({ u, p, today }: { u: CatalogUniversity; p: Program; today: string }) {
  const t = useT(words);
  const f = useFmt();
  const length = useLength();
  const institution = useInstitution(u, today);
  const notes = f.text(p.notes);
  const teach = p.teach.map((l) => f.teach(l)).join(', ');
  const open = <span className="pg-open">{t('undetermined')}</span>;
  return (
    <Part id="programme" title={t('about')} brief={[f.level(p.level), teach, length(p.months)].filter(Boolean).join(', ')}>
      <Facts items={[
        [t('f_level'), f.level(p.level)],
        [t('f_teach'), f.upper(teach) || open],
        [t('f_length'), length(p.months) || open],
        [t('f_fields'), inRow(p.fields.map((x) => f.field(x)))],
        [t('f_majors'), !!p.majors?.length && <Majors list={p.majors} />],
        ...institution,
      ]} />
      {notes && <div className="pg-notes"><h3 className="h3">{t('notes')}</h3><p className="prose">{notes}</p></div>}
    </Part>
  );
}

// --- where it comes from ---------------------------------------------------

/** Everything a card says of a programme, with where it is from. */
export const proofsOf = (p: Program): Proof[] => [
  p.checked, ...[...p.intakes, ...p.needs, ...p.routes, ...p.fees, ...p.grants].map((x) => x.proof), ...p.docs.flatMap((d) => d.proof ?? []),
];

/**
 * The pages these facts were taken from and the day each was last looked at; how old the oldest fact is, and how much is open.
 * `children`: what to do when something is wrong. On a phone it stays in sight below the closed list.
 */
export function Sources({ u, proofs, today, children }: { u: University; proofs: Proof[]; today: string; children?: ReactNode }) {
  const t = useT(words);
  const narrow = useNarrow();
  const say = useSay();
  const { f } = say;
  const days = proofs.filter((x) => x.state !== 'unknown' && x.at).map((x) => x.at).sort();
  const open = proofs.filter((x) => x.state === 'unknown').length;
  const used = u.sources
    .map((s, i) => ({ ...s, at: proofs.filter((x) => x.src === i && x.at).map((x) => x.at).sort().at(-1) }))
    .filter((_, i) => proofs.some((x) => x.src === i));
  return (
    <>
      <Part id="sources" title={t('sources')} brief={days.length ? t('b_sources', { n: used.length, day: f.day(days[0]) }) : t('never_checked')}>
        <div className="stack">
          <p className={days[0] && isStale({ state: 'confirmed', src: -1, at: days[0] }, today) ? 'pg-old' : undefined}>
            {days.length ? t('oldest', { day: f.day(days[0]) }) : t('never_checked')}{days.length > 0 && open > 0 && ` ${t('open_points', { n: open })}`}
          </p>
          {used.length ? (
            <ul className="pg-sources">
              {used.map((s) => (
                <li key={s.url}>
                  <a className="link" href={s.url} target="_blank" rel="noreferrer">{(s.title || new URL(s.url).hostname).split(OTHER_LETTERS).map((x, i) => (i % 2 ? <span key={i} lang={spoken(u.country)}>{x}</span> : x))}{'\u2060'}<Icon name="arrow-up-right" size={16} /></a>
                  <span className="small muted">{f.upper([say.t(s.kind === 'official' ? 'source' : s.kind === 'other' ? 'other_page' : s.kind), s.at && say.t('checked', { day: f.day(s.at) })].filter(Boolean).join(', '))}</span>
                </li>
              ))}
            </ul>
          ) : <p className="muted">{t('no_sources')}</p>}
          {!narrow && children}
        </div>
      </Part>
      {narrow && children}
    </>
  );
}
