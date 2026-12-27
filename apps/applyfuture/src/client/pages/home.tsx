// A student's home page: what matters today comes first. The next step of an application under way; without one, the field
// for telling about oneself and the whole way that follows from it. Then what else waits. The countries are counted only beside
// a next step: under the whole way they would say the same again in other numbers.
import { useMemo, useState, type ReactNode } from 'react';
import { tashkentToday } from '../../shared/dates';
import { NO_FILTER, results, wishesOf, type Found, type Results } from '../../shared/find';
import { nextStep, type Next } from '../../shared/next';
import type { Country } from '../../shared/names';
import type { Question } from '../../shared/profile';
import { universitiesFor } from '../../shared/standing';
import type { AppRow, DocInfo } from '../../shared/types';
import { askedBy, stillOpen } from '../answers/steps';
import { AppLine } from '../applications/row';
import { dueOf, groupOf, isLastDay, useOrder, wasSent } from '../applications/when';
import { isOwn, useWays, whereOf } from '../applications/words';
import { Bring } from '../choose/bring';
import { ChoiceBar } from '../choose/pick';
import { SendAll, SendReady, useReady } from '../choose/send';
import { useApp, useErrorText, useFmt, useT } from '../context';
import { useGet } from '../data';
import { answers, asked } from '../i18n/answers';
import { applications } from '../i18n/applications';
import { choose } from '../i18n/choose';
import { common } from '../i18n/common';
import { home, homeOwn } from '../i18n/home';
import { own } from '../i18n/own';
import { study } from '../i18n/study';
import { useChances, useProfile, useUnread, type Chances } from '../matches';
import { useDue, useNeedName } from '../papers/needed';
import { isBroken, planOf } from '../papers/plan';
import { useSaved } from '../places/saved';
import { Link, useRoute } from '../router';
import { askFor, small, useSay } from '../say';
import { hrefOf } from '../study/address';
import { awaited, useTelling } from '../study/countries';
import { Hidden, Lands, useHeadline } from '../study/lands';
import { useNeeded } from '../ui/docs';
import type { IconName } from '../ui/icons';
import { Btn, Estimate, Icon, Page, Row, Rows, Section, Show } from '../ui/kit';
import { Route, Steps } from '../ui/line';
import { Summit } from '../ui/logo';
import { useMyWay, WholeWay } from '../way';
import '../css/applications.css';
import '../css/home.css';
import '../css/study.css';

export default function Home() {
  const t = useT(home);
  const apps = useGet<{ applications: AppRow[] }>('/applications');
  const profile = useProfile();
  if (apps.data && profile.data) return <Today list={apps.data.applications} />;
  const error = apps.error ?? profile.error;
  const reload = async () => void (await Promise.all([apps.reload(), profile.reload()]));
  return <Page title={t('home')} aside={<Help />}><Show q={{ data: undefined, error, loading: !error, reload }} lines={8}>{() => null}</Show></Page>;
}

function Today({ list }: { list: AppRow[] }) {
  const t = useT(home);
  const order = useOrder();
  const chances = useChances();
  const { all, profile, told } = chances;
  const found = useMemo(() => (all && told ? results(all, wishesOf(profile)) : undefined), [all, profile, told]);
  const open = useMemo(() => (all && told ? stillOpen(profile, askedBy(all, profile)) : []), [all, profile, told]);

  const next = nextStep({ apps: list, today: tashkentToday(), profile });
  const live = order(list.filter((a) => a.turn !== 'nobody' || a.status === 'enrolled'));
  const won = live.find((a) => a.status === 'enrolled');
  const now: Now | null = 'app' in next ? next : won ? { kind: 'won', app: won } : null;
  const ready = useReady(list);
  const [sending, setSending] = useState(false);
  /** Several can go with one press, and nothing is more urgent: then that is the one thing to do, and no single one of them. */
  const bulk = ready.length > 1 && (now?.kind === 'wait' || (now?.kind === 'send' && !isLastDay(now.app)));
  /** Beside another next step; a single one that is the next step itself is not said twice. */
  const beside = !!now && !bulk && ready.some((a) => a.id !== now.app.id || now.kind !== 'send');
  const others = live.filter((a) => bulk || a.id !== now?.app.id);
  const mine = others.filter((a) => groupOf(a) === 'student').length;
  const me = useMyWay();
  const more = useT(choose);
  /** Come for more universities, although an application is under way. */
  const way = useRoute().query.has('way');
  /** Too late for a next step, but an application still waits for a word: whether it was submitted in time, for one. */
  const asks = !now && mine > 0;
  const also = <Also {...{ list, chances, found, now }} />;
  const rows = others.length > 0 && (
    <Section title={t(now && !bulk ? 'others' : 'my_apps')} action={<Link className="link nowrap" to="/apps">{t('show_all')}</Link>}>
      <div className="ap-list"><Rows>{others.slice(0, Math.min(5, Math.max(3, mine))).map((a) => <AppLine key={a.id} a={a} />)}</Rows></div>
    </Section>
  );

  return (
    <Page
      title={t('home')}
      aside={<>{now && (told ? <Where {...chances} found={found} /> : <Begin />)}{now && <Questions open={open.slice(0, 3)} />}<Help /></>}
    >
      <Bring />
      {now && !way ? <>{bulk ? <SendReady ready={ready} onOpen={() => setSending(true)} /> : <NextPanel now={now} />}{beside && <SendReady ready={ready} beside onOpen={() => setSending(true)} />}<div><Btn kind="soft" icon="plus" to="/?way=1&at=results">{more('back_to')}</Btn></div></> : <WholeWay me={me}><div className="stack g12 home-begin"><h2 className="answer">{t('begin')}</h2><p className="lead">{t('begin_tell')}</p></div></WholeWay>}
      {asks ? <>{rows}{also}</> : <>{also}{rows}</>}
      {!now && !told && <How />}
      {now && !way && <ChoiceBar />}
      {sending && <SendAll apps={list} onClose={() => setSending(false)} />}
    </Page>
  );
}

// --- the one thing to do now ---------------------------------------------------

type Now = Extract<Next, { app: AppRow }> | { kind: 'won'; app: AppRow };
function NextPanel({ now }: { now: Now }) {
  const { app, kind } = now;
  const t = useWays(home, homeOwn)(app);
  const a = useT(applications);
  const where = whereOf(useT(own), app);
  const f = useFmt();
  const docName = useNeedName();
  const today = tashkentToday();
  const uni = app.university.name;
  /** The university wants something more of an application that has been submitted. */
  const asked = kind === 'fix' && isOwn(app) && wasSent(app);
  const late = kind === 'offer' && !!app.offer_until && app.offer_until < today;
  /** There is no way left to draw: this is the top. */
  const top = kind === 'won' || (kind === 'offer' && !late);
  const by = (sure: 'papers_text' | 'send_text') =>
    app.send_by ? t(app.send_by < today ? 'send_late' : app.close_sure ? sure : `${sure}_about`, { uni, day: f.day(app.send_by) }) : t(`${sure}_no_day`, { uni });
  const [title, text, icon] = ((): [string, string, IconName?] => {
    switch (kind) {
      case 'offer': return [late ? a('offer_late_big') : t('offer'), t(late ? 'offer_late' : app.offer_until ? 'offer_text' : 'offer_text_no_day', { uni, day: f.day(app.offer_until) })];
      case 'won': return [a('won'), t('won_text', { uni })];
      case 'fix':
        if (!asked && app.back) return [t('fix'), t('fix_doc', { uni, doc: small(docName(app.back)) })];
        return [t(asked ? 'asked' : 'fix'), t(asked ? 'asked_text' : 'fix_text', { uni })];
      case 'interview': return [t('interview'), app.interview_at ? t('interview_text', { uni, when: f.moment(app.interview_at) }) : t('interview_text_no_day', { uni })];
      case 'submit': {
        const { close_on: day, close_sure: sure } = app;
        return [t(!day || day < today ? 'submit_soon' : !sure ? 'submit_about' : day === today ? 'submit_today' : 'submit', { day: f.day(day) }), t(app.status === 'submitted' ? 'submit_early' : 'submit_text', { uni, where })];
      }
      case 'papers': return [t('papers', { n: app.docs.total - app.docs.done }), by('papers_text'), 'upload-simple'];
      case 'fields': return [t('fields', { n: now.fields }), by('send_text'), 'note-pencil'];
      case 'send': return isLastDay(app) ? [t('submit_today'), t('submit_last', { uni, where })] : [t('send'), by('send_text'), 'paper-plane-tilt'];
      case 'wait': {
        if (app.status === 'waitlist') return [a('waitlist_big'), t('waitlist_text', { uni })];
        const ours = app.turn === 'staff' && dueOf(app);
        if (ours && ours < today) return [t('wait_slow'), t('wait_slow_text', { uni, day: f.day(ours) })];
        // It comes to the student alone: nobody of us would notice that it has not.
        if (isOwn(app) && app.turn !== 'staff' && app.expected_on && app.expected_on < today) return [t('wait_late'), t('wait_late_text', { uni, day: f.day(app.expected_on) })];
        return [t('wait'), app.turn === 'staff' ? t('wait_staff', { uni }) : app.expected_on && app.expected_on >= today ? t('wait_uni', { uni, day: f.day(app.expected_on) }) : t('wait_uni_no_day', { uni })];
      }
    }
  })();
  return (
    <section className="panel brand home-next">
      {top && <Summit />}
      <h2 className="answer">{title}</h2>
      <p className="lead">{text}</p>
      {!top && <Route line={app.line} shape="mini" />}
      <Btn size="l" to={`/apps/${app.id}`} icon={icon}>{t(kind === 'won' ? 'send_btn' : asked ? 'asked_btn' : `${kind}_btn`)}</Btn>
    </section>
  );
}

/** An application is under way already, and we know nothing about them yet: this is not the first thing on the page. */
function Begin() {
  const t = useT(home);
  return <Section title={t('where')}><div className="stack g16"><p className="prose">{t('begin_text')}</p><div><Btn kind="soft" to="/study/answers">{t('begin_btn')}</Btn></div></div></Section>;
}
function How() {
  const t = useT(home);
  const a = useT(applications);
  const steps = [
    ...(['answer', 'choose'] as const).map((k) => [t(`step_${k}`), t(`step_${k}_text`)]),
    ...(['docs', 'check', 'submit', 'answer'] as const).map((k) => [a(`how_${k}`), a(`how_${k}_text`)]),
  ];
  return <Section title={t('steps')}><Steps label={t('steps')} steps={steps.map(([title, text], i) => ({ title, text, state: i ? 'next' : 'now' }))} /></Section>;
}

// --- where one can apply ---------------------------------------------------------

/** Beside an application under way: how many universities in which countries, and the way to each. */
function Where({ all, catalog, profile, error, reload, found }: Chances & { found: Results | undefined }) {
  const t = useT(home);
  const s = useT(study);
  const c = useT(common);
  const say = useSay();
  const errorText = useErrorText();
  const headline = useHeadline();
  const unread = useUnread();
  const telling = useTelling(catalog?.countries ?? []);
  const { countries } = profile.goals;
  const wishes = useMemo(() => wishesOf(profile), [profile]);
  const unis = useMemo(() => (all ? universitiesFor(all, wishes) : []), [all, wishes]);

  const inside = ((): ReactNode => {
    if (!all || !catalog || !found) {
      if (!error) return <><span className="skeleton home-load" role="status" aria-label={c('loading')} /><span className="skeleton home-load lands" /></>;
      return <><p className="home-failed" role="alert"><Icon name="warning-circle/fill" size={20} />{errorText(error)}</p><Btn kind="line" icon="arrow-clockwise" onClick={() => void reload()}>{c('retry')}</Btn></>;
    }
    if (!all.length) return <p>{s('wait_told')}</p>;
    const here = catalog.countries.filter((k) => !awaited(k)).map((k) => k.code);
    if (countries.length && !countries.some((k) => here.includes(k))) return <p>{t('soon_text')}</p>;
    const lost = unread.filter((k) => !countries.length || countries.includes(k)).map(say.f.country).join(', ');
    const text = unis.length ? headline(unis, wishes).text : lost ? '' : t('none_text');
    const words = [text, unis.length && lost ? s('not_counted', { x: lost }) : ''].filter(Boolean).join(' ');
    const only = (code?: Country) => hrefOf({ f: { ...NO_FILTER, countries: code ? [code] : countries, levels: wishes.levels, fields: wishes.fields }, saved: false, unlock: null }, wishes);
    const lands = catalog.countries.filter((k) => k.state === 'open' && (!countries.length || countries.includes(k.code)));
    return (
      <>
        {words && <p>{words}</p>}
        <Lands all={all} f={wishes} list={unis} countries={lands} bare={only} unread={unread} onRetry={() => void reload()} to={(code) => hrefOf({ f: { ...wishes, countries: [code] }, saved: false, unlock: null }, wishes)} telling={telling} brief />
        <Hidden all={all} f={wishes} end={<Link className="link" to={only()}>{s('show_hidden')}</Link>} />
        <Estimate />
        {telling.sheet}
      </>
    );
  })();
  return <Section title={t('where')} action={<Link className="link nowrap" to="/study">{t('show_all')}</Link>}><div className="home-where">{inside}</div></Section>;
}

/** The answers that most programmes still wait for. */
function Questions({ open }: { open: { question: Question; count: number }[] }) {
  const t = useT(home);
  const s = useT(answers);
  const name = useT(asked);
  if (!open.length) return null;
  return (
    <Section title={t('open')}>
      <Rows>{open.map(({ question, count }) => <Row key={question} to={`${askFor(question)}&next=/`} title={name(question)} sub={s('still_n', { n: count })} />)}</Rows>
    </Section>
  );
}

// --- what else waits ---------------------------------------------------------------

/** News, papers and closing days that the panel above has not named yet. */
function Also({ list, chances: { all, profile, told }, found, now }: { list: AppRow[]; chances: Chances; found: Results | undefined; now: Now | null }) {
  const t = useT(home);
  const { f } = useSay();
  const { pulse } = useApp();
  const today = tashkentToday();
  const due = useDue(list, today);
  const needed = useNeeded().data?.needed;
  const docs = useGet<{ documents: DocInfo[] }>('/documents').data?.documents;
  const saved = useSaved()?.ids;
  const plan = useMemo(() => needed && docs && planOf({ needed, docs, apps: list, profile }, today, new Map()), [needed, docs, list, profile, today]);
  const [kept, closing] = useMemo(() => {
    if (!all || !found) return [[], []];
    const taken = new Set(list.filter((a) => a.turn !== 'nobody' || a.status === 'rejected').map((a) => a.university.id));
    const near = (some: Found[]) => some.filter((x) => x.days !== null && x.days <= 30 && !taken.has(x.university.id)
      // Not whoever takes a course first and applies for a later start: the closing day of today's is not theirs.
      && x.checks.find((k) => k.key === 'window')?.why === 'open').sort((x, y) => x.days! - y.days!);
    const mine = near(all.filter((x) => (x.group === 'a' || x.group === 'b') && saved?.includes(x.university.id)));
    return [mine.filter((x, i) => mine.findIndex((y) => y.university.id === x.university.id) === i), near(found.groups.a)];
  }, [all, found, list, saved]);

  const news = pulse?.messages ?? 0;
  const bad = plan?.fix.length ?? 0;
  const lack = plan?.open.filter((i) => !isBroken(i)).length ?? 0;
  const stops = plan?.stops.filter((x) => x.left) ?? [];
  // What the panel says already would only be noise here.
  const said = now?.kind === 'papers' ? now.app.docs.total - now.app.docs.done : 0;
  const nearest = ([x]: Found[]) => t('nearest', { uni: x.university.name, left: f.inDays(x.days!) });
  const line = (icon: IconName, title: string, sub: string, to: string, tone = '') => <Row key={icon} to={to} lead={<Icon name={icon} size={24} className={`home-icon ${tone}`} />} title={title} sub={sub} />;
  const lines = [
    news > 0 && line('chat-circle-text', t('news', { n: news }), t('news_text'), '/messages'),
    bad > 0 && line('warning-circle/fill', t('bad', { n: bad }), t('bad_text'), '/docs', 'bad'),
    stops.length > 0 && lack > said && line('files', t('lack', { n: lack }), `${t(stops.length > 1 ? 'lack_first' : 'lack_for', { uni: stops[0].university.name })} ${due(stops[0], true)}`, '/docs'),
    kept.length > 0 && line('star/fill', t('kept', { n: kept.length }), nearest(kept), '/study?saved=1&sort=date'),
    !now && closing.length > 0 && line('clock-countdown', t('closing', { n: closing.length }), nearest(closing), '/study?group=a&sort=date'),
    told && plan?.basic && lack > 0 && line('files', t('basics', { n: lack }), t('basics_text'), '/docs'),
  ].filter(Boolean);
  if (!lines.length) return null;
  return <Section title={t('also')}><Rows>{lines}</Rows></Section>;
}

function Help() {
  const { org } = useApp();
  const t = useT(home);
  const f = useFmt();
  const tel = org.phone.replace(/[^\d+]/g, '');
  return (
    <Section title={t('help')}>
      <div className="stack g12">
        <p className="muted">{t('help_text')}</p>
        <div className="cluster">
          <Btn kind="soft" icon="chat-circle-text" to="/messages">{t('help_btn')}</Btn>
          {tel && <a className="link home-tel" href={`tel:${tel}`}>{f.phone(org.phone)}</a>}
        </div>
        {org.hours && <p className="small muted">{f.hours(org.hours)}</p>}
      </div>
    </Section>
  );
}
