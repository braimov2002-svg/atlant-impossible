import { Fragment, useEffect } from 'react';
import type { Match } from '../../shared/suggest';
import type { AppRow } from '../../shared/types';
import { nextOf, type PageProps } from '../app';
import { useFmt, useT } from '../context';
import { useGet } from '../data';
import { fields, sections } from '../i18n/fields';
import { home } from '../i18n/home';
import { profile } from '../i18n/profile';
import { useProfile } from '../matches';
import { jump, nextOnEnter } from '../profile/ask';
import { DraftBox, stay, useDraft, useHead } from '../profile/draft';
import { FORMS } from '../profile/forms';
import { Fit, nextPart, Saved, Sign, Strip, Trouble, useFit, useLeft } from '../profile/sign';
import { go, Link, useRoute } from '../router';
import { SECTIONS, type Section as Part } from '../sections';
import { Btn, Estimate, Flag, IconBtn, Page, Row, Rows, Section, Show, Signal } from '../ui/kit';
import { Tile } from '../ui/tile';
import { useMedia } from '../ui/media';
import '../css/profile.css';

export default function Profile({ params }: PageProps) {
  const q = useProfile();
  const wide = useMedia('(min-width: 1100px)'); // as in profile.css
  const slim = useMedia('(max-width: 899px)');
  const t = useT(profile);
  const name = useT(sections);
  const part = SECTIONS.find((s) => s === params.section);
  const lost = !!params.section && !part;
  useEffect(() => {
    if (lost) void go('/profile', { replace: true });
  }, [lost]);
  return (
    <Page title={part && !wide ? name(part) : t('profile')} back={part && !wide ? '/profile' : undefined} actions={!part && slim && <IconBtn icon="gear" label={t('settings')} to="/settings" />}>
      <Show q={q} lines={8}>
        {(info) => <DraftBox info={info}>{wide ? <Desk part={part} /> : part ? <><Strip part={part} /><Trouble /><Form part={part} /></> : <Overview />}</DraftBox>}
      </Show>
    </Page>
  );
}

/** On a computer: the parts at the left, the open one beside them. */
function Desk({ part }: { part: Part | undefined }) {
  const { left } = useDraft();
  const t = useT(profile);
  const says = useLeft();
  const first = nextPart(left);
  useEffect(() => {
    if (part || !first) return;
    stay();
    void go(`/profile/${first}`, { replace: true });
  }, [part, first]);
  return (
    <div className="pf-desk">
      <div className="pf-side">
        <Sign open={part} title={<p className="pf-big">{says(Object.values(left), t('full'))}</p>}><Saved calm={t('by_itself')} /></Sign>
        <Trouble />
        {part && <Fit />}
      </div>
      {part ? <Form part={part} head /> : !first && <Finish />}
    </div>
  );
}

/** On a phone: how much is left and where to go on; the parts are pages of their own. */
function Overview() {
  const { p, left } = useDraft();
  const t = useT(profile);
  const says = useLeft();
  const fit = useFit();
  const top = useHead<HTMLHeadingElement>();
  const first = nextPart(left);
  const full = !first;
  const found = fit && `${fit.main}${fit.main.endsWith('?') ? '' : '.'} ${fit.more || t('full_text')}`;
  return (
    <>
      <Trouble />
      <Sign
        title={(
          <>
            <h2 ref={top} tabIndex={-1} className="answer pf-top">{says(Object.values(left), t('full'))}</h2>
            <p className="lead">{full ? found ?? t('full_text') : t('once')}</p>
            <Btn size="l" to={full ? '/universities' : `/profile/${first}`} onClick={stay}>{t(full ? 'see_universities' : p.goals.level || p.goals.countries.length ? 'next' : 'start')}</Btn>
          </>
        )}
      />
      {full ? <Best /> : <Fit />}
    </>
  );
}

/** An application or a university that lacks an answer sends the student here for it, and this is the way back. */
const BACK = { apps: 'to_app', u: 'to_uni', universities: 'to_unis' } as const;
function useErrand() {
  const next = nextOf(useRoute().query, '');
  const label = BACK[next.split(/[/?]/)[1] as keyof typeof BACK];
  return label && { next, label };
}

function Form({ part, head }: { part: Part; head?: boolean }) {
  const { p, left } = useDraft();
  const t = useT(profile);
  const name = useT(sections);
  const field = useT(fields);
  const Questions = FORMS[part];
  const errand = useErrand();
  const next = nextPart(left, part);
  const { wrong, open } = part === 'certs' ? { wrong: [], open: [] } : left[part];
  const first = wrong[0] ?? open[0];
  const label = (path: string) => (path === 'goals.level' ? t('level') : field(path as keyof typeof fields));
  const link = (path: string, words: string) => <button type="button" className="link" onClick={() => jump(path)}>{words}</button>;
  /** A few by their names; of many the number says more, and it is a link only if the button leads elsewhere. */
  const named = (title: string, many: string, paths: string[]) => paths.length > 0 && (
    <p>{paths.length > 3 ? (next || first !== paths[0] ? link(paths[0], many) : many) : <>{title}{paths.map((path, i) => <Fragment key={path}> <span className="pf-name">{link(path, label(path))}{i < paths.length - 1 && ','}</span></Fragment>)}</>}</p>
  );
  const top = useHead<HTMLDivElement>();
  return (
    <div className="pf-main">
      <div ref={top} tabIndex={-1} className="stack g8 pf-top">
        {head && <h2 className="h1">{name(part)}</h2>}
        <p className="lead muted">{t(part === 'family' && !p.goals.countries.includes('KR') ? 'family_later' : `${part}_text`)}</p>
      </div>
      {part === 'certs'
        ? <div className="pf-box"><Questions /></div> /* its sheet holds a form of its own */
        : <form className="pf-box" noValidate onSubmit={(e) => e.preventDefault()} onKeyDown={nextOnEnter}><div className="pf-form"><Questions /></div></form>}
      {/* The last open question is whether there is a certificate: it stands right above. */}
      {(errand || next || first || !left[part].open.length) && (
        <div className="pf-onward">
          {named(t('look'), t('fix', { n: wrong.length }), wrong)}
          {named(t('not_yet'), t('left', { n: open.length }), open)}
          {errand ? <Btn size="l" to={errand.next}>{t(errand.label)}</Btn>
            : next ? <Btn size="l" to={`/profile/${next}`} onClick={stay}>{t('next')}</Btn>
            : first ? <Btn size="l" onClick={() => jump(first)}>{t(wrong.length ? 'to_wrong' : 'to_left')}</Btn>
              : <Btn size="l" to="/profile" onClick={stay}>{t('done')}</Btn>}
          {next && !errand && <span className="muted">{t('next_part', { name: name(next) })}</span>}
        </div>
      )}
    </div>
  );
}

/** Nothing is left to ask: where to go now. */
function Finish() {
  const t = useT(profile);
  const fit = useFit();
  const top = useHead<HTMLDivElement>();
  if (!fit) return null;
  return (
    <div ref={top} tabIndex={-1} className="pf-main pf-top">
      <h2 className="answer">{fit.main}</h2>
      <p className="lead">{fit.more} {fit.open.length > 0 && t('full_text')}</p>
      <Btn size="l" className="pf-go" to="/universities">{t('see_universities')}</Btn>
      <Best />
    </div>
  );
}
/** As on the home page: where an application is already under way there is nothing left to suggest. */
function Best() {
  const h = useT(home);
  const f = useFmt();
  const fit = useFit();
  const apps = useGet<{ applications: AppRow[] }>('/applications');
  if (!fit || (!apps.data && !apps.error)) return null;
  const taken = new Set(apps.data?.applications.filter((a) => a.turn !== 'nobody').map((a) => a.university.id));
  const free = (all: Match[]) => all.filter((m) => !taken.has(m.university.id));
  const wished = free(fit.wished);
  const list = wished.length ? wished : free(fit.open);
  if (!list.length) return fit.judged ? <Estimate /> : null;
  return (
    <Section title={h('for_you')} action={<Link className="link pf-all" to="/universities">{h('show_all')}</Link>}>
      <Rows>
        {list.slice(0, 4).map(({ university: u, best }) => (
          <Row key={u.id} to={`/u/${u.slug}`} lead={<Tile word={u.slug} size={56} />} title={u.name} sub={<><Flag country={u.country} /> {u.city}</>} end={<Signal verdict={best.ev.verdict} />} />
        ))}
      </Rows>
      <Estimate />
    </Section>
  );
}
