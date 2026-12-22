import { tashkentToday } from '../../shared/dates';
import { nextStep, type Next } from '../../shared/next';
import { tally, unlocks } from '../../shared/suggest';
import type { AppRow, Catalog, DocInfo } from '../../shared/types';
import { useApp, useFmt, useT } from '../context';
import { useGet } from '../data';
import { home } from '../i18n/home';
import { useMatches, useProfile } from '../matches';
import { Link } from '../router';
import type { IconName } from '../ui/icons';
import { Btn, Estimate, Flag, Icon, Meter, Page, Row, Rows, Section, Show, Signal, Skeleton, StatusMark } from '../ui/kit';
import { Route, Steps } from '../ui/line';
import { Tile, TileRow } from '../ui/tile';
import '../css/home.css';

export default function Home() {
  const apps = useGet<{ applications: AppRow[] }>('/applications');
  const profile = useProfile();
  const { list, catalog } = useMatches();
  const t = useT(home);
  const f = useFmt();
  const percent = profile.data?.percent ?? 0;
  // Where an application is already under way there is nothing left to suggest.
  const taken = new Set(apps.data?.applications.filter((a) => a.turn !== 'nobody').map((a) => a.university.id));
  const free = list?.filter((m) => !taken.has(m.university.id)) ?? [];
  const open = free.filter((m) => ['safe', 'good', 'hard'].includes(m.best.ev.verdict));
  const best = (open.length ? open : free).slice(0, 4);
  const unlock = list && unlocks(list)[0];

  return (
    <Page title={t('home')} aside={<Side percent={profile.data?.percent} />}>
      <Show q={apps} lines={6}>
        {({ applications }) => {
          const next = nextStep({ apps: applications, percent, today: tashkentToday(), profile: profile.data?.profile });
          const active = applications.filter((a) => a.turn !== 'nobody');
          return (
            <>
              {profile.data || next.kind !== 'profile' ? <NextPanel next={next} open={list ? tally(list) : null} /> : <Skeleton lines={5} />}
              {active.length > 0 && (
                <Section title={t('my_apps')} action={<Link className="link" to="/apps">{t('show_all')}</Link>}>
                  <Rows>{active.slice(0, 5).map((a) => <AppLine key={a.id} a={a} />)}</Rows>
                </Section>
              )}
              {next.kind === 'profile' && profile.data && <Start catalog={catalog} />}
            </>
          );
        }}
      </Show>
      {best.length > 0 && percent >= 60 && (
        <Section title={t(open.length ? 'for_you' : 'closest')} action={<Link className="link" to="/universities">{t('show_all')}</Link>}>
          <Rows>
            {best.map(({ university: u, best: b }) => (
              <Row
                key={u.id} to={`/u/${u.slug}`} lead={<Tile word={u.slug} size={56} />} title={u.name} end={<Signal verdict={b.ev.verdict} />}
                sub={<><Flag country={u.country} /> {u.city}{b.program.level === 'foundation' ? `, ${f.level('foundation').toLowerCase()}` : ''}{b.ev.intake?.close && b.ev.verdict !== 'wait' ? `, ${t(b.ev.intake.sure ? 'until' : 'until_about', { day: f.day(b.ev.intake.close) })}` : ''}</>}
              />
            ))}
          </Rows>
          <Estimate />
          {unlock && unlock.count > 1 && (
            <Link className="unlock" to={`/universities?unlock=${unlock.test}`}>
              <Icon name="key" size={26} /><b>{t('unlock', { test: f.result(unlock.test, unlock.min), n: unlock.count })}</b><Icon name="caret-right" size={18} />
            </Link>
          )}
        </Section>
      )}
    </Page>
  );
}

/** For somebody who has just arrived: what will happen, and what there is to choose from. */
function Start({ catalog }: { catalog: Catalog | undefined }) {
  const t = useT(home);
  const steps = ['profile', 'choose', 'docs', 'send', 'answer'] as const;
  const list = catalog?.universities ?? [];
  return (
    <div className="home-start">
      <Section title={t('steps')}>
        <Steps label={t('steps')} steps={steps.map((k, i) => ({ title: t(`step_${k}`), text: t(`step_${k}_text`), state: i ? 'next' : 'now' }))} />
      </Section>
      {list.length > 0 && (
        <Section title={t('wall', { n: list.length })} action={<Link className="link" to="/universities">{t('show_all')}</Link>}>
          <Link className="home-wall" to="/universities">
            <span className="home-few">{list.slice(0, 20).map((u) => <Tile key={u.id} word={u.slug} size={64} />)}</span>
            <p className="muted">{t('wall_text', { n: new Set(list.map((u) => u.country)).size })}</p>
          </Link>
        </Section>
      )}
    </div>
  );
}

function AppLine({ a }: { a: AppRow }) {
  const f = useFmt();
  return (
    <Row to={`/apps/${a.id}`} lead={<Tile word={a.university.slug} size={56} />} title={a.university.name} sub={[f.text(a.program.name), a.term && f.term(a.term)].filter(Boolean).join(', ')} end={<span className="app-state"><StatusMark status={a.status} /><Route line={a.line} shape="mini" /></span>} />
  );
}

/** The page's answer: the one thing to do now. */
function NextPanel({ next, open }: { next: Next; open: ReturnType<typeof tally> | null }) {
  const t = useT(home);
  const f = useFmt();
  const today = tashkentToday();
  let title: string = '';
  let text = '';
  let btn: string = '';
  let to = '/';
  let icon: IconName | undefined;
  if ('app' in next) {
    const { app: a, kind } = next;
    const uni = a.university.name;
    to = `/apps/${a.id}`;
    btn = t(`${kind}_btn`);
    if (kind === 'offer') {
      title = t('offer');
      text = a.offer_until ? t(a.offer_until < today ? 'offer_late' : 'offer_text', { uni, day: f.day(a.offer_until) }) : t('offer_text_no_day', { uni });
    } else if (kind === 'fix') {
      title = t('fix');
      text = t('fix_text', { uni });
    } else if (kind === 'interview') {
      title = t('interview');
      text = t('interview_text', { uni, when: f.moment(a.interview_at) });
    } else if (kind === 'papers') {
      title = t('papers', { n: a.docs.total - a.docs.done });
      text = a.send_by ? t(a.send_by < today ? 'send_late' : a.close_sure ? 'papers_text' : 'papers_text_about', { uni, day: f.day(a.send_by) }) : t('papers_text_no_day', { uni });
      icon = 'upload-simple';
    } else if (kind === 'send' || kind === 'fields') {
      title = 'fields' in next ? t('fields', { n: next.fields }) : t('send');
      text = a.send_by ? t(a.send_by < today ? 'send_late' : a.close_sure ? 'send_text' : 'send_text_about', { uni, day: f.day(a.send_by) }) : t('send_text_no_day', { uni });
      icon = kind === 'send' ? 'paper-plane-tilt' : 'note-pencil';
    } else {
      title = t('wait');
      text = a.turn === 'staff' ? t('wait_staff', { uni }) : a.expected_on && a.expected_on >= today ? t('wait_uni', { uni, day: f.day(a.expected_on) }) : t('wait_uni_no_day', { uni });
    }
  } else if (next.kind === 'profile') {
    [title, text, btn, to] = [t('profile_big'), t('profile_text'), t('profile_btn'), '/profile'];
  } else {
    const n = open ? open.safe + open.good + open.hard : 0;
    [title, text, btn, to] = n ? [t('choose', { n }), t('choose_text'), t('choose_btn'), '/universities'] : [t('choose_none'), t('choose_none_text'), t('choose_btn'), '/universities'];
  }
  return (
    <section className={`panel cobalt home-next ${next.kind === 'offer' ? 'home-offer' : ''}`}>
      {next.kind === 'offer' && <TileRow words={Array.from({ length: 14 }, (_, i) => `${next.app.university.slug}${i || ''}`)} size={56} className="home-tiles" />}
      <h2 className="answer">{title}</h2>
      <p className="lead">{text}</p>
      <Btn size="l" to={to} icon={icon}>{btn}</Btn>
    </section>
  );
}

function Side({ percent }: { percent: number | undefined }) {
  const { org } = useApp();
  const t = useT(home);
  const f = useFmt();
  const docs = useGet<{ documents: DocInfo[] }>('/documents');
  const main = docs.data?.documents.filter((d) => d.part === 'main') ?? [];
  const bad = docs.data?.documents.filter((d) => d.status === 'rejected').length ?? 0;
  const tel = org.phone.replace(/[^\d+]/g, '');
  return (
    <>
      <Section title={t('ready')}>
        <div className="stack g12">
          {percent !== undefined && (
            <Link className="ready" to="/profile">
              <span>{percent >= 100 ? t('profile_done') : t('profile_part', { n: percent })}</span>
              <Meter value={percent} label={t('profile')} />
            </Link>
          )}
          {docs.data && (
            <Link className="ready" to="/docs">
              <span>{t('docs_n', { n: main.length })}</span>
              {bad > 0 && <span className="ready-bad"><Icon name="warning-circle/fill" size={18} />{t('docs_bad', { n: bad })}</span>}
            </Link>
          )}
        </div>
      </Section>
      <Section title={t('help')}>
        <div className="stack g12">
          <p className="muted">{t('help_text')}</p>
          <div className="cluster">
            <Btn kind="soft" icon="chat-circle-text" to="/messages">{t('help_btn')}</Btn>
            {tel && <a className="link" href={`tel:${tel}`}>{f.phone(org.phone)}</a>}
          </div>
          {org.hours && <p className="small muted">{f.hours(org.hours)}</p>}
        </div>
      </Section>
    </>
  );
}
