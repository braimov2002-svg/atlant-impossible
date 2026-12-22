// What we know about the university, where it comes from, and the look at the official page before submitting.
import { daysBetween, tashkentToday } from '../../../shared/dates';
import type { DocNeed, Program, Source } from '../../../shared/catalog';
import type { Level } from '../../../shared/names';
import type { AppDetail, CatalogUniversity } from '../../../shared/types';
import { api } from '../../api';
import { useFmt, useMe, useT } from '../../context';
import { invalidate, useAction } from '../../data';
import { desk } from '../../i18n/desk';
import { places } from '../../i18n/places';
import { useCatalog } from '../../matches';
import { split } from '../../papers/plan';
import { Sheet, toast } from '../../ui/float';
import { Banner, Btn, ErrorLine, Facts, Fold, Icon, Section, Show } from '../../ui/kit';
import { useSay } from '../universities/say';
import type { Open } from './case';
import { hostOf } from './letters';
import { isOurs } from './words';

const OLD = 90;
/** Nobody of us has compared it with the official pages, or too long ago. */
export const isStale = (u: Pick<CatalogUniversity, 'checked_at' | 'checked_by'>) => !u.checked_by || daysBetween(u.checked_at.slice(0, 10), tashkentToday()) > OLD;

export function UniPart({ a, uni, open }: { a: AppDetail; uni: CatalogUniversity | undefined; open: (o: Open) => void }) {
  const t = useT(desk);
  const f = useFmt();
  if (!uni) return null;
  return (
    <Section title={t('uni_data')}>
      <div className="stack g12">
        {/* While it is being submitted, the same stands next to the next step; afterwards it comes too late. */}
        {isStale(uni) && isOurs(a) && a.status !== 'preparing' && <Banner tone="warn" title={t('stale')} action={<Btn kind="line" size="s" onClick={() => open({ do: 'compare' })}>{t('stale_btn')}</Btn>} />}
        <p>{t(uni.checked_by ? 'uni_checked' : 'uni_collected', { day: f.day(uni.checked_at) })}</p>
        {a.full_program.confidence === 'secondary' && <p>{t('uni_second')}</p>}
        <Links uni={uni} level={a.program.level} />
      </div>
    </Section>
  );
}

// The catalog does not say which programme a page is about, but its title nearly always does.
const ABOUT: Partial<Record<Level, RegExp>> = {
  language: /korean language|language (institute|cent|course|education|program)|korean (regular )?(course|program)|institute of international education|한국어|\bD-4/i,
  foundation: /foundation|preparatory|studienkolleg|pathway|pre-master/i,
  bachelor: /undergraduate|bachelor|freshm|first-year/i,
  master: /\bgraduate|\bmaster|\bMBA\b/i,
};
const FOR_KOREANS = /\bKoreans\b|Korean applicants/;
/** The university's own pages first, among them those about this level, last those about another one. */
const distance = (s: Source, level: Level | undefined) => {
  const own = level && ABOUT[level]?.test(s.title) && !FOR_KOREANS.test(s.title);
  return (s.official ? 0 : 3) + (!level || own ? 0 : Object.values(ABOUT).some((r) => r.test(s.title)) ? 2 : 1);
};

const FEW = 3;
/** A long list does not push the figures away. */
function Links({ uni, level }: { uni: CatalogUniversity; level?: Level }) {
  const t = useT(desk);
  const w = useT(places);
  const all = [...uni.sources].sort((x, y) => distance(x, level) - distance(y, level));
  const few = all.length > FEW + 1 ? FEW : all.length;
  const list = (part: typeof all) => (
    <ul className="dk-sources">
      {part.map((s) => <li key={s.url}><Icon name="arrow-up-right" size={18} /><span><a className="link" href={s.url} target="_blank" rel="noreferrer">{s.title}</a> <small className="muted">{hostOf(s.url)}{!s.official && `, ${w('not_official')}`}</small></span></li>)}
    </ul>
  );
  return <>{list(all.slice(0, few))}{all.length > few && <Fold title={t('uni_more', { n: all.length - few })}>{list(all.slice(few))}</Fold>}</>;
}

/** What we say about it, next to the pages it comes from. The tick is for the whole university. `code`: the programme it is about. */
export function CompareSheet({ id, name, code, onClose }: { id: number; name: string; code?: string; onClose: () => void }) {
  const t = useT(desk);
  const q = useCatalog();
  const uni = q.data?.universities.find((u) => u.id === id);
  const { busy, error, run } = useAction();
  const save = () => run(async () => {
    await api('POST', `/staff/universities/${id}/checked`);
    invalidate();
    toast(t('compared'));
    onClose();
  });
  return (
    <Sheet title={name} onClose={onClose} foot={uni && <><Btn kind="quiet" onClick={onClose}>{t('cancel')}</Btn><Btn icon="check" busy={busy} onClick={() => void save()}>{t('compare_yes')}</Btn></>}>
      <div className="stack g20">
        <Show q={q} lines={8}>{() => (uni ? <Compare uni={uni} code={code} /> : <p className="muted">{t('compare_gone')}</p>)}</Show>
        <ErrorLine error={error} />
      </div>
    </Sheet>
  );
}

function Compare({ uni, code }: { uni: CatalogUniversity; code?: string }) {
  const t = useT(desk);
  const w = useT(places);
  const me = useMe();
  const f = useFmt();
  const first = uni.programs.find((p) => p.code === code) ?? (uni.programs.length === 1 ? uni.programs[0] : undefined);
  const others = uni.programs.filter((p) => p !== first);
  return (
    <div className="stack g20">
      <p>{t('compare_how')}</p>
      <div className="stack g12"><Links uni={uni} level={first?.level} /></div>
      {first && <section><h3 className="h3">{f.text(first.name)}</h3><Figures p={first} /></section>}
      {others.length > 0 && (
        <section>
          {!first && <h3 className="h3">{w('ways')}</h3>}
          {others.map((p) => <Fold key={p.code} title={f.text(p.name)}><Figures p={p} /></Fold>)}
        </section>
      )}
      <p className="muted">{others.length > 0 && t('compare_all', { n: uni.programs.length })} {t(me.role === 'admin' ? 'compare_wrong_admin' : 'compare_wrong')}</p>
      {me.role === 'admin' && <div><Btn kind="line" size="s" icon="pencil-simple" to={`/staff/catalog/${uni.id}`}>{t('compare_edit')}</Btn></div>}
    </div>
  );
}

function Figures({ p }: { p: Program }) {
  const t = useT(desk);
  const w = useT(places);
  const f = useFmt();
  const say = useSay();
  const today = tashkentToday();
  const unknown = <span className="muted">{t('unknown')}</span>;
  const money = (x: Program['fee']) => (!x ? unknown : x.amount ? f.money(x.amount, x.currency) : w('none_free'));
  const paper = (d: DocNeed) => {
    const note = f.text(d.note);
    const [name, rest] = d.type === 'other' && note ? split(note) : [f.doc(d.type), note];
    return <>{name} <small>{[say.paper(d), rest].filter(Boolean).join('. ')}</small></>;
  };
  const rounds = p.intakes.filter((i) => (i.close ?? `${i.term}-01`) >= today);
  return (
    <Facts
      items={[
        [t('w_closes'), rounds.length ? rounds.map((i, n) => <span key={n} className="dk-round">{!i.close ? t('unknown') : i.soft ? w(i.sure ? 'until_soft' : 'until_soft_about', { day: f.day(i.close) }) : `${i.sure ? '' : `${t('about_date')} `}${f.day(i.close)}`} <small>{t('starts', { term: f.term(i.term) })}{i.docs_by && `, ${t('docs_by', { day: f.day(i.docs_by) })}`}</small></span>) : unknown],
        [w('needs'), say.sum(p).needs || unknown],
        [w('fee'), money(p.fee)],
        [t('tuition'), p.tuition ? (p.tuition.max ? f.tuition(p) : w('none_free')) : unknown],
        [w('funds'), money(p.funds)],
        [w('method'), p.method ? t(`m_${p.method}`) : unknown],
        [t('papers'), p.docs.length ? <ul className="dk-asked">{p.docs.map((d, n) => <li key={n}>{paper(d)}</li>)}</ul> : unknown],
      ]}
    />
  );
}
