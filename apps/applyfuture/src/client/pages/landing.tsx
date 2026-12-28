// The first page for visitors. It opens with one large field: whoever tells about themselves gets their whole way,
// counted from the real catalog. Below it, in plain words: how that works, where the data comes from,
// which countries there are, what happens with an application, and what people ask.
import { useEffect, useMemo, type ReactNode } from 'react';
import type { Fee, Proof } from '../../shared/catalog';
import { emptyProfile } from '../../shared/profile';
import { AutoNote } from '../auto';
import { useApp, useFmt, useT } from '../context';
import '../css/landing.css';
import { desktop } from '../desktop';
import { landing } from '../i18n/landing';
import { inApp } from '../install';
import { useChances, useHead } from '../matches';
import { Link } from '../router';
import { useSay } from '../say';
import { programPath } from '../study/row';
import { GroupLetter, Origin } from '../ui/checks';
import { Banner, Btn, ErrorLine, Flag, Fold, Icon, Skeleton, Tag, useHeading } from '../ui/kit';
import { Steps } from '../ui/line';
import { useMyWay, WholeWay } from '../way';

export default function Landing() {
  const { online } = useApp();
  const t = useT(landing);
  const head = useHeading();
  const me = useMyWay();
  useEffect(() => {
    document.title = `${t('title')} — ApplyFuture`;
  }, [t]);
  return (
    <div className="la">
      <div className="la-finder">
        <header className="la-head">
          {!online && <Banner tone="warn" icon="wifi-slash">{t('offline')}</Banner>}
          <h1 className="la-title" ref={head} tabIndex={-1}>{t('title')}</h1>
          <p className="lead">{t('lead')}</p>
        </header>
        <WholeWay me={me} />
      </div>
      <How />
      <Trust />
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

function Trust() {
  const t = useT(landing);
  return (
    <Part title={t('trust')}>
      <p className="lead">{t('trust_lead')}</p>
      <Example />
      <ul className="la-list">{(['unknown', 'old', 'wrong'] as const).map((k) => <li key={k}>{t(`trust_${k}`)}</li>)}</ul>
    </Part>
  );
}

const nobody = emptyProfile();
/** One real programme with what it asks for and what it costs, each with its page and day; best one where the page leaves something open. */
function Example() {
  // It shows a page and its days, not anybody's chances.
  const { all, error } = useChances(nobody);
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
  // Its place is kept: what comes in later would push the page down under somebody's eyes and keys.
  if (!all && !error) return <Skeleton lines={8} />;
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
