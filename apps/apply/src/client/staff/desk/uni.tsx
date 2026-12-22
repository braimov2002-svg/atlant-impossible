// What we know about the university, where it comes from, and the look at the official page before submitting.
import { daysBetween, tashkentToday } from '../../../shared/dates';
import type { Program } from '../../../shared/catalog';
import type { AppDetail, CatalogUniversity } from '../../../shared/types';
import { api } from '../../api';
import { useFmt, useMe, useT } from '../../context';
import { invalidate, useAction } from '../../data';
import { desk } from '../../i18n/desk';
import { places } from '../../i18n/places';
import { Sheet, toast } from '../../ui/float';
import { Banner, Btn, ErrorLine, Facts, Fold, Icon, Section } from '../../ui/kit';
import type { Open } from './case';
import { hostOf } from './letters';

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
        {/* While it is being submitted, the same stands next to the next step. */}
        {isStale(uni) && a.status !== 'preparing' && <Banner tone="warn" title={t('stale')} action={<Btn kind="line" size="s" onClick={() => open({ do: 'compare' })}>{t('stale_btn')}</Btn>} />}
        <p>{t(uni.checked_by ? 'uni_checked' : 'uni_collected', { day: f.day(uni.checked_at) })}</p>
        {a.full_program.confidence === 'secondary' && <p>{t('uni_second')}</p>}
        <Links uni={uni} />
      </div>
    </Section>
  );
}

const FEW = 3;
/** The university's own pages first; a long list does not push the figures away. */
function Links({ uni }: { uni: CatalogUniversity }) {
  const t = useT(desk);
  const all = [...uni.sources].sort((x, y) => Number(y.official) - Number(x.official));
  const few = all.length > FEW + 1 ? FEW : all.length;
  const list = (part: typeof all) => (
    <ul className="dk-sources">
      {part.map((s) => <li key={s.url}><Icon name="arrow-up-right" size={18} /><span><a className="link" href={s.url} target="_blank" rel="noreferrer">{s.title}</a> <small className="muted">{hostOf(s.url)}</small></span></li>)}
    </ul>
  );
  return <>{list(all.slice(0, few))}{all.length > few && <Fold title={t('uni_more', { n: all.length - few })}>{list(all.slice(few))}</Fold>}</>;
}

/** The figures that decide, next to the pages they come from. The tick is for the whole university. */
export function CompareSheet({ uni, code, onClose }: { uni: CatalogUniversity; code?: string; onClose: () => void }) {
  const t = useT(desk);
  const me = useMe();
  const f = useFmt();
  const { busy, error, run } = useAction();
  const save = () => run(async () => {
    await api('POST', `/staff/universities/${uni.id}/checked`);
    invalidate();
    toast(t('compared'));
    onClose();
  });
  const first = uni.programs.find((p) => p.code === code);
  const rest = uni.programs.filter((p) => p !== first);
  return (
    <Sheet title={uni.name} onClose={onClose} foot={<><Btn kind="quiet" onClick={onClose}>{t('cancel')}</Btn><Btn icon="check" busy={busy} onClick={() => void save()}>{t('compare_yes')}</Btn></>}>
      <div className="stack g20">
        <p>{t('compare_how')}</p>
        <div className="stack g12"><Links uni={uni} /></div>
        {first && <section><h3 className="h3">{f.text(first.name)}</h3><Figures p={first} /></section>}
        {rest.length === 1 && !first ? <section><h3 className="h3">{f.text(rest[0].name)}</h3><Figures p={rest[0]} /></section>
          : rest.map((p) => <Fold key={p.code} title={`${f.text(p.name)}, ${f.level(p.level).toLowerCase()}`}><Figures p={p} /></Fold>)}
        <p className="muted">{t('compare_all', { n: uni.programs.length })} {t(me.role === 'admin' ? 'compare_wrong_admin' : 'compare_wrong')}</p>
        {me.role === 'admin' && <div><Btn kind="line" size="s" icon="pencil-simple" to={`/staff/catalog/${uni.id}`}>{t('compare_edit')}</Btn></div>}
        <ErrorLine error={error} />
      </div>
    </Sheet>
  );
}

function Figures({ p }: { p: Program }) {
  const t = useT(desk);
  const w = useT(places);
  const f = useFmt();
  const today = tashkentToday();
  const unknown = <span className="muted">{t('unknown')}</span>;
  const money = (x: Program['fee']) => (!x ? unknown : x.amount ? f.money(x.amount, x.currency) : w('none_free'));
  const rounds = p.intakes.filter((i) => (i.close ?? `${i.term}-01`) >= today);
  return (
    <Facts
      items={[
        [t('w_closes'), rounds.length ? rounds.map((i) => <span key={i.term} className="dk-round">{!i.close ? t('unknown') : i.soft ? w(i.sure ? 'until_soft' : 'until_soft_about', { day: f.day(i.close) }) : `${i.sure ? '' : `${t('about_date')} `}${f.day(i.close)}`} <small>{t('starts', { term: f.term(i.term) })}</small></span>) : unknown],
        [w('fee'), money(p.fee)],
        [t('tuition'), p.tuition ? (p.tuition.max ? f.tuition(p) : w('none_free')) : unknown],
        [w('funds'), money(p.funds)],
        [t('exams'), p.tests.length ? p.tests.map((x) => f.result(x.test, x.min)).join(', ') : unknown],
        [w('method'), p.method ? t(`m_${p.method}`) : unknown],
        [t('papers'), p.docs.filter((d) => d.required).map((d) => f.doc(d.type)).join(', ')],
      ]}
    />
  );
}
