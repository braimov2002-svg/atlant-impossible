// One list of papers for everything that was chosen: each paper once, in the way it has to go, with what is said of it.
import { alike, countOf, type Ask, type Paper, type PaperState, type PaperWay } from '../../shared/choose';
import { useFmt, useT } from '../context';
import { choose } from '../i18n/choose';
import { papers as docWords } from '../i18n/papers';
import { useNeedName } from '../papers/needed';
import { small } from '../say';
import { DOC_ICON } from '../ui/docs';
import type { IconName } from '../ui/icons';
import { Fold, Icon } from '../ui/kit';
import { Tile } from '../ui/tile';

const LOOK: Record<PaperState, [IconName, string]> = {
  here: ['check-circle/fill', 'ok'], some: ['circle-half', ''], told: ['check', ''], missing: ['minus', ''], bad: ['warning-circle/fill', 'bad'],
};
const NOW: { way: PaperWay; icon: IconName; title: 'g_upload' | 'g_post' | 'g_direct' }[] = [
  { way: 'upload', icon: 'upload-simple', title: 'g_upload' }, { way: 'post', icon: 'envelope-simple', title: 'g_post' }, { way: 'direct', icon: 'user', title: 'g_direct' },
];

export function PaperList({ papers, unis, today }: { papers: Paper[]; /** How many universities are chosen. */ unis: number; today: string }) {
  const t = useT(choose);
  const name = useNeedName();
  const { need, here } = countOf(papers);
  // Ids below 0: a visitor's, on this device.
  const local = new Set(papers.flatMap((p) => [p.item, ...p.parts]).flatMap((i) => (i.doc_id !== null && i.doc_id < 0 ? [i.doc_id] : []))).size;
  const at = (when: Paper['when'], way?: PaperWay) => papers.filter((p) => p.when === when && p.way !== 'form' && (!way || p.way === way));
  const forms = papers.filter((p) => p.way === 'form' && p.when !== 'free');
  const day = useDay(today);
  const dated = papers.filter((p) => p.by && p.way !== 'form');
  // One day for all of them is said once, above the list.
  const once = dated.length > 1 && dated.every((p) => p.by === dated[0].by && p.sure === dated[0].sure) ? dated[0] : null;
  const first = once && whoseDay(dated);
  const rows = (list: Paper[]) => <ul className="ch-papers">{list.map((p) => <Line key={p.key} p={p} unis={unis} today={today} dated={!once} />)}</ul>;
  const free = at('free');
  const later = at('later');
  const blanks = (us: boolean) => forms.filter((p) => p.for.some((a) => (a.university.submit === 'portal') !== us)).map((p) => small(name(p.item))).join(', ');
  return (
    <section className="ch-list" aria-label={t('papers')}>
      <h2 className="h2" tabIndex={-1}>{t('papers')}</h2>
      <p className="muted">{t('papers_n', { n: need })}{here > 0 && <>, <b className="ch-ok">{t('papers_here', { here })}</b></>}</p>
      {once ? <p><b>{t('needed_by', { day: day(once) })}</b>{first && <>. {t('first_is', { uni: first })}</>}</p> : dated.length > 0 && <p>{t('each_by')}</p>}
      {local > 0 && <p className="small muted">{t('held_here', { n: local })}</p>}
      {NOW.map(({ way, icon, title }) => {
        const list = at('now', way);
        return list.length > 0 && <section key={way} data-way={way}><h3 className="ch-way"><Icon name={icon} size={20} />{t(title)}</h3>{rows(list)}</section>;
      })}
      {later.length > 0 && <section data-way="later"><h3 className="ch-way"><Icon name="clock" size={20} />{t('g_later')}</h3>{rows(later)}</section>}
      {blanks(false) && <p className="small muted">{t('form', { docs: blanks(false) })}</p>}
      {blanks(true) && <p className="small muted">{t('form_us', { docs: blanks(true) })}</p>}
      {free.length > 0 && <Fold title={t('g_free', { n: free.length })}>{rows(free)}</Fold>}
    </section>
  );
}

/** Where the universities have days of their own: whose is the first one. */
const whoseDay = (list: Paper[]) => {
  const asks = list.flatMap((p) => p.for);
  const by = list[0].by;
  return asks.every((a) => a.by === by) ? '' : [...new Set(asks.filter((a) => a.by === by).map((a) => a.university.name))].join(', ');
};

/** «13-yanvargacha»: the day to hand it in here. */
function useDay(today: string) {
  const t = useT(choose);
  const f = useFmt();
  return (p: Paper) => (!p.by ? '' : p.by < today ? t('by_now') : t(p.sure ? 'by' : 'by_about', { day: f.day(p.by) }));
}

/** «aslidan skan, apostil, ingliz yoki koreys tiliga tarjima» */
function useForms() {
  const t = useT(choose);
  const f = useFmt();
  return (a: Ask) => [
    (a.apostille || a.langs || a.original) && t('scan'), a.apostille && t(a.apostille === 'later' ? 'apostille_later' : 'apostille'),
    a.langs && t('translation', { langs: a.langs.map((l) => f.teach(l)).join(t('or')) }), a.original && t(a.original === 'after' ? 'original_after' : 'original'),
  ].filter(Boolean).join(', ');
}

function Line({ p, unis, today, dated }: { p: Paper; unis: number; today: string; /** Its day is not said above the list. */ dated: boolean }) {
  const t = useT(choose);
  const f = useFmt();
  const name = useNeedName();
  const forms = useForms();
  const same = alike(p.for);
  const [icon, tone] = LOOK[p.state];
  const day = useDay(today)(p);
  const first = p.by && whoseDay([p]);
  const d = useT(docWords);
  // Where they differ, the whole of it is what all want together; who wants what stands below.
  const all: Ask = same ? p.for[0] : {
    ...p.for[0], original: p.for.some((a) => a.original === 'now') ? 'now' : p.for.find((a) => a.original)?.original, langs: p.parts.filter((i) => i.part === 'translation')[0]?.langs,
    apostille: p.for.some((a) => a.apostille === 'now') ? 'now' : p.for.find((a) => a.apostille)?.apostille,
  };
  const what = p.way === 'direct' ? '' : forms(all);
  const said = p.for.some((a) => f.text(a.note)) || !same;
  // Only who is not meant by «all» has to be named.
  const whom = p.for.length === unis ? '' : p.for.map((a) => a.university.name).join(', ');
  return (
    <li className="ch-paper" data-paper={p.type} data-state={p.state}>
      <Icon name={DOC_ICON[p.type]} size={26} />
      <div>
        <h4>{name(p.item)}</h4>
        {what && <p>{f.upper(what)}</p>}
        {p.item.usual && <p className="muted">{d('usual')}</p>}
        {p.copies > 1 && <p>{f.upper(t('each', { n: p.copies }))}</p>}
        {whom && <p className="muted">{t('for_some', { list: whom })}</p>}
        {(p.post || (dated && day)) && <p className="muted">{f.upper([dated && day && day + (first ? ` (${first})` : ''), p.post && (p.post < today ? t('post_now') : t('post_by', { day: f.day(p.post) }))].filter(Boolean).join(', '))}</p>}
        {said && (
          <Fold title={t(p.for.length > 1 ? 'says' : 'says_one')}>
            <ul className="ch-says">
              {p.for.map((a) => (
                <li key={a.university.id}>
                  <Tile word={a.university.slug} size={28} />
                  <span><b>{a.university.name}</b>{[!same && f.upper(forms(a)), f.text(a.note)].filter(Boolean).map((x, i) => <span key={i}>{x}</span>)}{(same || !forms(a)) && !f.text(a.note) && <span className="muted">{t('says_none')}</span>}</span>
                </li>
              ))}
            </ul>
          </Fold>
        )}
      </div>
      {/* What is asked for only later is no gap today. */}
      {p.way !== 'direct' && !(p.when === 'later' && p.state === 'missing') && <span className={`doc-state ${tone}`}><Icon name={icon} size={18} />{t(`s_${p.state}`)}</span>}
    </li>
  );
}
