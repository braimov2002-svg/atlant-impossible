import { Fragment, useEffect, type ReactNode } from 'react';
import type { Found } from '../../shared/find';
import type { AppRow } from '../../shared/types';
import { AskedBox } from '../answers/questions';
import { TallyPanel, useTally, type Tally } from '../answers/tally';
import { nextOf, type PageProps } from '../app';
import { useT } from '../context';
import { useGet } from '../data';
import { answers } from '../i18n/answers';
import { fields, sections } from '../i18n/fields';
import { profile } from '../i18n/profile';
import { useProfile } from '../matches';
import { jump, nextOnEnter } from '../profile/ask';
import { DraftBox, stay, useArrival, useDraft } from '../profile/draft';
import { FORMS } from '../profile/forms';
import { nextPart, Saved, Sign, Strip, Trouble, useLeft } from '../profile/sign';
import { go, Link, useRoute } from '../router';
import { SECTIONS, type Section as Part } from '../sections';
import { FoundList, FoundRow } from '../study/row';
import { Btn, Estimate, IconBtn, Page, Section, Show, Skeleton } from '../ui/kit';
import { useMedia } from '../ui/media';
import '../css/profile.css';

export default function Profile({ params }: PageProps) {
  const q = useProfile();
  const wide = useMedia('(min-width: 1100px)'); // as in profile.css
  const slim = useMedia('(max-width: 1023px)');
  const t = useT(profile);
  const name = useT(sections);
  const part = SECTIONS.find((s) => s === params.section);
  const lost = !!params.section && !part;
  useEffect(() => {
    if (lost) void go('/profile', { replace: true });
  }, [lost]);
  return (
    <Page title={part && !wide ? name(part) : t('profile')} back={part && !wide ? '/profile' : undefined} actions={!part && slim && <IconBtn icon="gear" label={t('settings')} to="/settings" />}>
      <Show q={q} lines={8} wait={(wide || !part) && <div className="pf-desk stack g24"><span className="skeleton box" /><Skeleton lines={8} /></div>}>{(info) => <DraftBox info={info}><Whole part={part} wide={wide} /></DraftBox>}</Show>
    </Page>
  );
}
function Whole({ part, wide }: { part: Part | undefined; wide: boolean }) {
  const tally = useTally();
  return (
    <AskedBox value={tally.asked}>
      {wide ? <Desk part={part} tally={tally} /> : part ? <><Strip part={part} tally={tally} /><Trouble /><Form part={part} /></> : <Overview tally={tally} />}
    </AskedBox>
  );
}

/** What the answers bring, with the way there. */
function Results({ tally, brief }: { tally: Tally; brief?: boolean }) {
  const t = useT(answers);
  return <TallyPanel tally={tally} brief={brief} action={<Btn kind="soft" full to="/study">{t(tally.is === 'empty' ? 'see_countries' : 'see')}</Btn>} />;
}

/** On a computer: the parts at the left, the open one beside them. */
function Desk({ part, tally }: { part: Part | undefined; tally: Tally }) {
  const { left, state } = useDraft();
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
        <Sign open={part} title={<h2 className="pf-big">{says(Object.values(left), t('full'))}</h2>}>{state !== 'failed' && <Saved calm={t('by_itself')} />}</Sign>
        <Trouble />
        {part ? <Results tally={tally} brief /> : <TallyPanel tally={tally} brief />}
      </div>
      {part ? <Form part={part} head /> : !first && <Finish tally={tally} />}
    </div>
  );
}

/** On a phone: how much is left and where to go on; the parts are pages of their own. */
function Overview({ tally }: { tally: Tally }) {
  const { p, left } = useDraft();
  const t = useT(profile);
  const says = useLeft();
  const top = useArrival<HTMLHeadingElement>();
  const first = nextPart(left);
  return (
    <>
      <Trouble />
      <Sign
        title={(
          <>
            <h2 ref={top} tabIndex={-1} className="answer pf-top">{says(Object.values(left), t('full'))}</h2>
            {first
              ? <><p className="lead">{t('once')}</p><Btn size="l" to={`/profile/${first}`} onClick={stay}>{t(p.goals.level || p.goals.countries.length ? 'next' : 'start')}</Btn></>
              : <Onward tally={tally} />}
          </>
        )}
      />
      {first ? <Results tally={tally} /> : <><TallyPanel tally={tally} /><Best tally={tally} /></>}
    </>
  );
}

/** Nothing is left to ask: where to go now. */
function Onward({ tally }: { tally: Tally }) {
  const t = useT(profile);
  const a = useT(answers);
  const { is, groups: { a: now, b: later } } = tally;
  const [text, way] = is === 'empty' ? [t('full_wait'), a('see_countries')]
    : is === 'loading' || is === 'failed' || now.length + later.length ? [t('full_text'), t('see_universities')]
      : [t('full_short'), t('see_results')];
  return <><p className="lead">{text}</p><Btn size="l" className="pf-go" to="/study">{way}</Btn></>;
}
function Finish({ tally }: { tally: Tally }) {
  const top = useArrival<HTMLDivElement>();
  return (
    <div ref={top} tabIndex={-1} className="pf-main pf-top">
      <Onward tally={tally} />
      <Best tally={tally} />
    </div>
  );
}
/** What is open for them, or, if nothing is, what comes nearest. Where an application is already under way there is nothing left to suggest. */
function Best({ tally: { groups } }: { tally: Tally }) {
  const t = useT(profile);
  const { data, error } = useGet<{ applications: AppRow[] }>('/applications');
  if (!data && !error) return null;
  const taken = new Set(data?.applications.filter((a) => a.turn !== 'nobody').map((a) => a.university.id));
  const free = (list: Found[]) => list.filter((f) => !taken.has(f.university.id));
  const open = free([...groups.a, ...groups.b]);
  const list = open.length ? open : free(groups.c);
  if (!list.length) return null;
  const title = t(open.length ? 'best' : 'near');
  return (
    <Section title={title} action={<Link className="link pf-all" to="/study">{t('show_all')}</Link>}>
      <FoundList label={title}>{list.slice(0, 3).map((f) => <FoundRow key={`${f.university.id} ${f.base.code}`} f={f} />)}</FoundList>
      <Estimate />
    </Section>
  );
}

/** An application or a university that lacks an answer sends the student here for it, and this is the way back. */
const BACK = { apps: 'to_app', u: 'to_place', study: 'to_study' } as const;
function useErrand() {
  const next = nextOf(useRoute().query, '');
  const label = BACK[next.split(/[/?]/)[1] as keyof typeof BACK];
  return label && { next, label };
}

function Form({ part, head }: { part: Part; head?: boolean }) {
  const { p, left } = useDraft();
  const t = useT(profile);
  const a = useT(answers);
  const name = useT(sections);
  const field = useT(fields);
  const Questions = FORMS[part];
  const errand = useErrand();
  const next = nextPart(left, part);
  const { wrong, open } = left[part];
  const first = wrong[0] ?? open[0];
  const link = (path: string, words: ReactNode) => <button type="button" className="link" onClick={() => jump(path)}>{words}</button>;
  /** A few by their names; of many the number says more, and it is a link only if the button leads elsewhere. */
  const named = (title: string, many: string, paths: string[]) => paths.length > 0 && (
    <p>{paths.length > 3 ? (next || first !== paths[0] ? link(paths[0], many) : many) : <>{title}{paths.map((path, i) => <Fragment key={path}> <span className="pf-name">{link(path, field(path as keyof typeof fields))}{i < paths.length - 1 && ','}</span></Fragment>)}</>}</p>
  );
  const top = useArrival<HTMLDivElement>();
  return (
    <div className="pf-main">
      <div ref={top} tabIndex={-1} className="stack g8 pf-top">
        {head && <h2 className="h1">{name(part)}</h2>}
        <p className="lead muted">{t(part === 'family' && !p.goals.countries.includes('KR') ? 'family_later' : `${part}_text`)}</p>
      </div>
      {/* No form: a certificate has one of its own inside. */}
      <div className="pf-box" onKeyDown={nextOnEnter}><div className="pf-form"><Questions /></div></div>
      <div className="pf-onward">
        {named(t('look'), t('fix', { n: wrong.length }), wrong)}
        {named(t('not_yet'), t('left', { n: open.length }), open)}
        {errand ? <Btn size="l" className="pf-next" to={errand.next}>{a(errand.label)}</Btn>
          : next ? <Btn size="l" className="pf-next" to={`/profile/${next}`} onClick={stay}>{t('next')}</Btn>
          : first ? <Btn size="l" className="pf-next" onClick={() => jump(first)}>{t(wrong.length ? 'to_wrong' : 'to_left')}</Btn>
            : <Btn size="l" className="pf-next" to="/profile" onClick={stay}>{t('done')}</Btn>}
        {next && !errand && <span className="muted">{t('next_part', { name: name(next) })}</span>}
      </div>
    </div>
  );
}
