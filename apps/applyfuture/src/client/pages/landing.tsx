// The first page for visitors. It opens with the finder itself: four questions whose answers move the letters
// at once, counted from the real catalog. Below it, in plain words: how that works, where the data comes from,
// which countries there are, what happens with an application, and what people ask.
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { activeKeys, results, unlocks, wishesOf, type Found, type Results } from '../../shared/find';
import type { Fee, Proof } from '../../shared/catalog';
import type { Profile } from '../../shared/profile';
import { askedBy, isDone, NOTHING, ORDER, type Asked } from '../answers/steps';
import { AutoNote, proofsIn } from '../auto';
import { useApp, useFmt, useT } from '../context';
import '../css/landing.css';
import { desktop } from '../desktop';
import { forgetGuest } from '../guest';
import { Letters } from '../home/letters';
import { Questions } from '../home/quick';
import { answers } from '../i18n/answers';
import { landing } from '../i18n/landing';
import { inApp } from '../install';
import { useChances, useHead, usePerson } from '../matches';
import { Link } from '../router';
import { useSay } from '../say';
import { FoundList, FoundRow, programPath } from '../study/row';
import { GroupLetter, Origin } from '../ui/checks';
import { Banner, Btn, ErrorLine, Estimate, Flag, Fold, Icon, Skeleton, Tag, useHeading, useCalm } from '../ui/kit';
import { Steps } from '../ui/line';

export default function Landing() {
  const { online } = useApp();
  const t = useT(landing);
  const head = useHeading();
  const { profile, told, tell } = usePerson();
  // A pressed answer shows at once, the count follows it.
  const later = useDeferredValue(profile);
  const { all, error, reload } = useChances(later);
  const found = useMemo(() => all && results(all, wishesOf(later)), [all, later]);
  const asked = useMemo(() => (all ? askedBy(all, later) : NOTHING), [all, later]);
  const open = useMemo(() => new Set(asked.open.keys()), [asked]);
  useEffect(() => {
    document.title = `${t('title')} — ApplyFuture`;
  }, [t]);
  // Whoever deletes the answers begins again at the first question.
  const ask = useRef<HTMLDivElement>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (round) ask.current?.querySelector('input')?.focus();
  }, [round]);
  return (
    <div className="la">
      <div className="la-finder">
        <header className="la-head">
          {!online && <Banner tone="warn" icon="wifi-slash">{t('offline')}</Banner>}
          <h1 className="la-title" ref={head} tabIndex={-1}>{t('title')}</h1>
          <p className="lead">{t('lead')}</p>
        </header>
        <div className="la-ask" ref={ask}>
          <Questions key={round} {...{ tell, all, open }} p={profile} />
          <p className="la-free">
            {t('free')} {told && <button type="button" className="link" onClick={() => { forgetGuest(); setRound(round + 1); }}>{t('forget')}</button>}
          </p>
        </div>
        <Board {...{ found, asked, told, error, reload }} empty={all?.length === 0} busy={later !== profile} p={later} />
      </div>
      {told && found && found.total > 0 && <Nearest found={found} />}
      <How />
      <Trust all={all} />
      <Lands />
      <Way />
      {!desktop && !inApp() && (
        <Part title={t('app')}>
          <p>{t('app_text')}</p>
          <p><Btn kind="line" to="/install">{t('install')}</Btn></p>
        </Part>
      )}
      <Asks />
      <div className="la-end">
        <p className="la-title">{t('slogan')}</p>
        <Btn size="l" to="/study/answers">{t('begin')}</Btn>
      </div>
    </div>
  );
}

// --- the letters, and the way on --------------------------------------------

/** On a phone the letters stay at the lower edge while one answers, and come to rest below the questions. */
function Board({ found, asked, told, error, reload, empty, busy, p }: {
  found: Results | undefined; asked: Asked; told: boolean; error: unknown; reload: () => Promise<void>; /** No institution has been confirmed yet. */ empty: boolean; busy: boolean; p: Profile;
}) {
  const t = useT(landing);
  const q = useT(answers);
  const f = useFmt();
  const { a = [], b = [], c = [], no = [] } = found?.groups ?? {};
  const failed = !found && !!error;
  const blank = empty || failed;
  const lands = new Set([...a, ...b, ...c, ...no].map((x) => x.university.country)).size;
  const over = t('over', { n: found?.total ?? 0, k: lands });
  const calm = useCalm(told && found && !empty ? q('tally_sr', { a: a.length, b: b.length, c: c.length }) : '');
  const done = ORDER.every((s) => isDone(s, p, asked));
  const list = <Btn kind={done ? 'main' : 'line'} size="l" to="/study">{t('see')}</Btn>;
  return (
    <div className="la-board">
      <h2 className="sr">{t('board')}</h2>
      {!failed && (
        <p className="la-over">
          {empty ? t('first') : !found ? <span className="skeleton" /> : found.total > 0 ? (p.goals.level ? `${f.upper(f.level(p.goals.level))}: ${over}` : over) : t(activeKeys(wishesOf(p)).join() === 'levels' ? 'none_level' : 'none_wishes')}
        </p>
      )}
      <div className={`la-strip${blank ? ' blank' : ''}`}>
        <Letters {...{ found, blank, busy }} tall />
        {failed && <div className="la-failed"><ErrorLine error={error} /><Btn kind="line" size="s" icon="arrow-clockwise" onClick={() => void reload()}>{t('retry')}</Btn></div>}
      </div>
      <p className="sr" role="status">{calm}</p>
      <div className="la-said">
        {empty ? <p>{t('first_text')}</p> : found && found.total > 0 && <Meaning {...{ c, no, told }} />}
        <div className="la-go">
          {done && list}
          <Btn kind={done ? 'line' : 'main'} size="l" to="/study/answers">{t(done ? 'go_change' : told ? 'go_rest' : 'go_all')}</Btn>
          {!done && !empty && list}
        </div>
      </div>
    </div>
  );
}

/** What stands behind the numbers: one certificate that would open several, and what still depends on answers. */
function Meaning({ c, no, told }: { c: Found[]; no: Found[]; told: boolean }) {
  const t = useT(landing);
  const f = useFmt();
  if (!told) return <p>{t('start')}</p>;
  const [key] = unlocks(c);
  /** They have had one: only a new one helps. */
  const again = key && c.some((x) => x.steps.some((s) => s.checks.some((k) => k.why === 'cert_ended' && k.test === key.test)));
  const waiting = c.filter((x) => x.steps.some((s) => s.kind === 'tell')).length;
  return (
    <>
      <p>
        {key && `${t(again ? 'unlock_new' : 'unlock', { n: key.count, x: f.result(key.test, key.min).replaceAll(' ', '\u00a0') })} `}
        {waiting > 0 ? t('waiting', { n: waiting }) : !key && t('settled')}
      </p>
      {no.length > 0 && <p><Link className="link" to="/study?group=no">{t('not_now', { n: no.length })}</Link></p>}
    </>
  );
}

/** Three programmes to look at, each at another institution. */
function Nearest({ found }: { found: Results }) {
  const t = useT(landing);
  const { a, b, c } = found.groups;
  const seen = new Set<number>();
  const best = [...a, ...b, ...c].filter(({ university: { id } }) => !seen.has(id) && seen.add(id)).slice(0, 3);
  if (!best.length) return null;
  return (
    <Part title={t('nearest')}>
      <FoundList label={t('nearest')}>{best.map((x) => <FoundRow key={x.university.id} f={x} />)}</FoundList>
      <AutoNote proofs={proofsIn(best)} />
      <Estimate />
    </Part>
  );
}

// --- below, quiet -----------------------------------------------------------

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="la-part"><h2 className="h1">{title}</h2><div className="la-body">{children}</div></section>
);

function How() {
  const t = useT(landing);
  return (
    <Part title={t('how')}>
      <ol className="la-how">
        <li><h3 className="h2">{t('how_answer')}</h3><p>{t('how_answer_text')}</p></li>
        <li>
          <h3 className="h2">{t('how_compare')}</h3>
          <p>{t('how_compare_text')}</p>
          <ul className="la-means">{(['a', 'b', 'c'] as const).map((g) => <li key={g}><GroupLetter group={g} /><span><span className="sr">{g.toUpperCase()}: </span>{t(`how_${g}`)}</span></li>)}</ul>
        </li>
        <li><h3 className="h2">{t('how_next')}</h3><p>{t('how_next_text')}</p></li>
      </ol>
    </Part>
  );
}

function Trust({ all }: { all: Found[] | undefined }) {
  const t = useT(landing);
  return (
    <Part title={t('trust')}>
      <p className="lead">{t('trust_lead')}</p>
      <Example all={all} />
      <ul className="la-list">{(['unknown', 'old', 'wrong'] as const).map((k) => <li key={k}>{t(`trust_${k}`)}</li>)}</ul>
    </Part>
  );
}

/** One real programme with what it asks for and what it costs, each with its page and day; best one where the page leaves something open. */
function Example({ all }: { all: Found[] | undefined }) {
  const t = useT(landing);
  const say = useSay();
  const shown = useMemo(() => {
    const some = (all ?? []).flatMap((x) => {
      const fee = (kind: Fee['kind']) => x.program.fees.find((v) => v.kind === kind);
      const [price, more] = [fee('tuition'), fee('application')];
      const way = x.checks.find((k) => k.key === 'language')?.ways?.find((w) => w.route === 'certificate' && w.proof?.state === 'confirmed' && !w.doubt);
      return way && price?.min && price.proof.state === 'confirmed' && more ? [{ x, way, price, more }] : [];
    });
    return some.find((s) => s.more.min === null) ?? some[0];
  }, [all]);
  if (!shown) return null;
  const { x, way, price, more } = shown;
  const u = x.university;
  const line = (label: string, value: string, proof: Proof | null, term?: string) => <div><dt>{label}</dt><dd>{value && <b>{value}</b>}<Origin proof={proof} sources={u.sources} term={term} /></dd></div>;
  const cost = (label: string, fee: Fee) => line(label, fee.min === null ? '' : say.f.upper(say.f.fee(fee)), fee.proof, fee.term);
  return (
    <figure className="la-example">
      <figcaption>{t('example')}</figcaption>
      <p><Link className="link" to={programPath(x)}>{u.name}</Link>{say.f.text(x.program.name)}{u.demo && <Tag>DEMO</Tag>}</p>
      <dl>
        {line(say.t('n_language'), say.way(way), way.proof)}
        {cost(t('tuition'), price)}
        {cost(t('fee'), more)}
      </dl>
    </figure>
  );
}

function Lands() {
  const t = useT(landing);
  const say = useSay();
  const { f } = say;
  const { data, error } = useHead();
  if (error && !data) return null;
  const of = (state: 'open' | 'soon') => data?.countries.filter((k) => k.state === state) ?? [];
  const soon = of('soon');
  return (
    <Part title={t('lands')}>
      {!data ? <Skeleton lines={6} /> : (
        <>
          <ul className="la-lands">
            {of('open').map(({ code, list, entered }) => (
              <li key={code}>
                <Flag country={code} />
                <Link className="link" to={`/study?country=${code}`}>{f.country(code)}</Link>
                <p>{!entered ? t('first_here') : list ? t('covered', { m: entered, n: list.count }) : t('entered', { m: entered })}</p>
                {list && <span className="origin"><a href={list.url} target="_blank" rel="noreferrer">{say.t('register')}<Icon name="arrow-up-right" size={14} /></a><span>{say.t('checked', { day: f.day(list.at) })}</span></span>}
              </li>
            ))}
          </ul>
          {soon.length > 0 && (
            <>
              <h3 className="h2">{t('lands_soon')}</h3>
              <ul className="la-soon">{soon.map(({ code }) => <li key={code}><Flag country={code} />{f.country(code)}</li>)}</ul>
              <p>{t('soon_text')} <Link className="link" to="/register?next=/study">{t('register')}</Link></p>
            </>
          )}
        </>
      )}
    </Part>
  );
}

function Way() {
  const t = useT(landing);
  return (
    <Part title={t('way')}>
      <Steps label={t('way')} steps={(['papers', 'check', 'submit', 'review', 'answer', 'place'] as const).map((k) => ({ title: t(`way_${k}`), text: t(`way_${k}_text`) }))} />
    </Part>
  );
}

function Asks() {
  const { features } = useApp();
  const t = useT(landing);
  const ask = (key: 'none' | 'cost' | 'sure' | 'who' | 'missing' | 'answer', more?: ReactNode) => <Fold title={t(`ask_${key}`)}><p>{t(`ask_${key}_text`)}</p>{more}</Fold>;
  const link = (key: 'who' | 'missing', to: string) => <p><Link className="link" to={to}>{t(`ask_${key}_more`)}</Link></p>;
  const also = [features.push && t('ask_answer_push'), features.mail && t('ask_answer_mail')].filter(Boolean).join(' ');
  return (
    <Part title={t('asks')}>
      <div className="la-asks">
        {ask('none')}
        {ask('cost')}
        {ask('sure')}
        {ask('who', link('who', '/privacy'))}
        {ask('missing', link('missing', '/register?next=/requests'))}
        {ask('answer', also && <p>{also}</p>)}
      </div>
    </Part>
  );
}
