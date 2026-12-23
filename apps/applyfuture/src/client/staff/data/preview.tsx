// «See it as a student»: our staff answer the first questions of the questionnaire and see the very results a student
// would see if everything that is entered were confirmed. Nothing here changes any data: the answers stay in memory.
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { emptyProfile, cleanProfile, type Profile, type Question } from '../../../shared/profile';
import type { CatalogUniversity } from '../../../shared/types';
import { ASK, AskedBox } from '../../answers/questions';
import { askedBy, NOTHING, questionIn } from '../../answers/steps';
import { nextOf } from '../../app';
import { put, useKept } from '../../data';
import { GivenBox, type Given } from '../../given';
import type { Answers } from '../../guest';
import { hasTold, useChances } from '../../matches';
import { Results } from '../../pages/study';
import { nextOnEnter } from '../../profile/ask';
import { DraftBox, useDraft } from '../../profile/draft';
import { go, useRoute } from '../../router';
import { Banner, Btn, Empty, Icon, Meter, Page, Show, Skeleton } from '../../ui/kit';
import { useWords } from './facts';
import { deskOf } from './institution/way';
import { useEntered, type Entered } from './preview/entered';
import '../../css/profile.css';
import '../../css/data.css';

const PAGE = '/staff/data/preview';
/** What decides most; whatever else the programmes want to know is asked from the results. */
const FEW: readonly Question[] = ['level', 'fields', 'countries', 'education', 'certs'];
/** The answers stay in memory until the app is closed or somebody signs out: they are nobody's profile. */
const KEPT = 'preview';
const nobody = emptyProfile();
const tell = async (a: Answers) => put<Profile>(`kept:${KEPT}`, (old) => cleanProfile(a, old ?? nobody));

export default function Preview() {
  const { t } = useWords();
  const { query } = useRoute();
  const [profile, setProfile] = useKept<Profile>(KEPT, nobody);
  const entered = useEntered();
  const { made, head, catalog } = entered;
  const told = hasTold(profile);
  const asks = query.get('ask');
  const asking = asks !== null || !told;

  const program = useCallback<Given['program']>((f) => {
    const { id } = f.university as CatalogUniversity;
    const row = made.get(id)?.programs[f.base.code];
    return row ? deskOf(id, { view: 'programs', program: String(row) }) : deskOf(id);
  }, [made]);
  const end = useCallback((u: CatalogUniversity): ReactNode => <Unchecked u={u} made={made} />, [made]);
  const person = useMemo<Given['person']>(() => ({ profile, told, wait: false, error: null, tell }), [profile, told]);
  const given: Given = {
    head, catalog, person, program, end, page: PAGE, unread: entered.failed.countries.map((k) => k.code),
    ask: (q) => `${PAGE}?${new URLSearchParams({ ask: q, next: location.pathname + location.search })}`,
  };
  // The address says which of the two it is: the questions do not turn into results under the first answer.
  useEffect(() => {
    if (asks === null && !told) void go(`${PAGE}?ask=all`, { replace: true });
  }, [asks, told]);

  return (
    <GivenBox value={given}>
      <Page title={t('pv_title')} back="/staff/data" actions={!asking && <Btn kind="line" size="s" to={`${PAGE}?ask=all`}>{t('pv_answers')}</Btn>}>
        <div className="pv">
          <p className="pv-mark"><Icon name="eye-slash" size={20} />{t('pv_mark')}</p>
          <div className="pv-in">
            {/* Read once, before the questions; above the results the mark says it in one line and stays in sight. */}
            {asking && <Banner tone="warn" title={t('pv_warn')}>{t('pv_warn_text')}</Banner>}
            <State e={entered} />
            {asking ? <DraftBox info={{ profile }}><Questions told={told} onForget={() => setProfile(nobody)} /></DraftBox> : <Found e={entered} />}
          </div>
        </div>
      </Page>
    </GivenBox>
  );
}

/** How far the reading is, what could not be read, and how much of it nobody has checked. */
function State({ e: { all, done, made, failed, retry, catalog } }: { e: Entered }) {
  const { t, f } = useWords();
  const sum = useMemo(() => [...made.values()].reduce((n, x) => ({ rows: n.rows + x.rows, drafts: n.drafts + x.drafts, auto: n.auto + x.auto }), { rows: 0, drafts: 0, auto: 0 }), [made]);
  if (catalog.error) return null; // the page says so
  const names = [...failed.countries.map((k) => f.text(k.name)), ...failed.places.map((x) => x.name)];
  return (
    <>
      {catalog.loading ? (
        <div className="pv-read">
          <p>{all === undefined ? t('pv_lists') : t('pv_read', { x: done, n: all })}</p>
          <Meter value={done} max={all ?? 1} label={t('pv_reading')} />
        </div>
      ) : made.size > 0 && <p className="muted">{t('pv_sum', { n: sum.rows, x: f.num(sum.drafts) })} {sum.auto > 0 && `${t('pv_sum_auto', { x: f.num(sum.auto) })} `}{t('pv_left_out')}</p>}
      <p className="sr" role="status">{catalog.loading ? t('pv_reading') : t('pv_ready')}</p>
      {!catalog.loading && names.length > 0 && (
        <Banner tone="bad" title={t('pv_failed', { n: names.length })} action={<Btn kind="line" size="s" icon="arrow-clockwise" onClick={retry}>{t('retry')}</Btn>}>
          {t('pv_failed_text', { x: names.length > 4 ? `${names.slice(0, 4).join(', ')}…` : names.join(', ') })}
        </Banner>
      )}
    </>
  );
}

function Found({ e }: { e: Entered }) {
  const { t } = useWords();
  const { all, catalog, profile, told } = useChances();
  if (catalog && !catalog.universities.length && !e.failed.places.length && !e.failed.countries.length) return <Empty icon="database" title={t('pv_none')} action={<Btn to="/staff/data">{t('pv_to_desk')}</Btn>}>{t('pv_none_text')}</Empty>;
  if (all && catalog) return <Results {...{ all, catalog, profile, told }} />;
  return e.catalog.error ? <Show q={{ ...e.catalog, data: undefined }}>{() => null}</Show> : <Skeleton rows={5} />;
}

/** The same questions as students get, all on one page; from the results one leads to a single one. */
function Questions({ told, onForget }: { told: boolean; onForget: () => void }) {
  const { t } = useWords();
  const { p } = useDraft();
  const { query } = useRoute();
  const { all } = useChances(p);
  const asked = useMemo(() => (all ? askedBy(all, p) : NOTHING), [all, p]);
  const one = questionIn(new URLSearchParams({ q: query.get('ask') ?? '' }));
  const list = one ? [one] : FEW;
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (one) top.current?.focus({ preventScroll: true });
  }, [one]);
  return (
    <AskedBox value={asked}>
      <section className="an-form" onKeyDown={nextOnEnter}>
        <div className="stack g4"><h2 ref={top} tabIndex={-1} className="h2">{t(one ? 'pv_one' : 'pv_ask')}</h2><p className="muted">{t('pv_ask_text')}</p></div>
        {list.map((q) => { const Ask = ASK[q]; return <Ask key={q} />; })}
        <div className="an-onward">
          <Btn size="l" className="pf-next" disabled={!told} to={told ? nextOf(query, PAGE) : undefined}>{t('pv_see')}</Btn>
          {told && !one && <Btn kind="quiet" size="l" onClick={onForget}>{t('pv_forget')}</Btn>}
          {!told && <p className="muted">{t('pv_first')}</p>}
        </div>
      </section>
    </AskedBox>
  );
}

/** At the end of every line: how much of it nobody has compared with its page yet, and where that is done. */
function Unchecked({ u, made }: { u: CatalogUniversity; made: Entered['made'] }) {
  const { t, f } = useWords();
  const x = made.get(u.id);
  if (!x) return null;
  return (
    <div className="pv-end">
      <div className="pv-counts">
        {x.drafts > 0 && <span className="warn"><Icon name="warning/fill" size={18} />{t('pv_unchecked', { n: x.rows, x: f.num(x.drafts) })}</span>}
        {x.auto > 0 && <span className="auto"><Icon name="gear" size={18} />{t('pv_auto', { n: x.rows, x: f.num(x.auto) })}</span>}
        {!x.drafts && !x.auto && <span><Icon name="check-circle/fill" size={18} />{t('pv_checked')}</span>}
      </div>
      <Btn kind="line" size="s" to={deskOf(u.id)} aria-label={`${t('pv_open')}: ${u.name}`}>{t('pv_open')}</Btn>
    </div>
  );
}
