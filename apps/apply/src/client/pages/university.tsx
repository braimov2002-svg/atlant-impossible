// «Can I get into this one, and what does it take?»
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { placeOf } from '../../shared/checklist';
import { tashkentToday } from '../../shared/dates';
import { evaluate, openIntakes, statKey } from '../../shared/match';
import { LEVELS, type Level } from '../../shared/names';
import type { Profile } from '../../shared/profile';
import { levelOf, matchAll } from '../../shared/suggest';
import type { Catalog, CatalogUniversity } from '../../shared/types';
import type { PageProps } from '../app';
import { useApp, useFmt, useT } from '../context';
import { useGet } from '../data';
import { useGuest } from '../guest';
import { places } from '../i18n/places';
import { useCatalog, useMatches } from '../matches';
import { Answer, useStep, type Chosen } from '../places/answer';
import { Answers } from '../places/answers';
import { askAt } from '../places/ask';
import { Costs, Dates, How, Sources, Words } from '../places/facts';
import { Papers } from '../places/papers';
import { Star, useSaved } from '../places/saved';
import { Ways, Wishes } from '../places/ways';
import { useWide } from '../places/wide';
import { line, useWords } from '../places/words';
import { useRoute } from '../router';
import { Checks } from '../ui/checks';
import { Banner, Btn, Empty, Estimate, Flag, Icon, Page, Section, Show } from '../ui/kit';
import { Tile } from '../ui/tile';
import '../css/places.css';

export default function UniversityPage({ params: { slug } }: PageProps) {
  const { user } = useApp();
  const t = useT(places);
  const guest = useGuest();
  const saved = useSaved();
  const { catalog, profile, list, error, reload } = useMatches({}, user ? undefined : (guest ?? undefined));
  const { error: missed } = useCatalog();
  // Both are asked for together with the catalog, not after it. The first decides what the button says: the page waits for it.
  const mine = user?.role === 'student';
  const apps = useGet(mine ? '/applications' : null);
  useGet(mine ? '/documents' : null);
  const u = catalog?.universities.find((x) => x.slug === slug);
  // It may have been added after this device read the list: read it once more before saying no.
  const looked = useRef(false);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!catalog || u || looked.current) return;
    looked.current = true;
    void reload().then(() => setGone(true));
  }, [catalog, u]);

  return (
    <Page title={u?.name ?? t('universities')} back="/universities" actions={u && saved && <Star id={u.id} name={u.name} saved={saved} />}>
      {gone && !u && !missed ? (
        <Empty icon="buildings" title={t('gone')} action={<Btn to="/universities">{t('see_all')}</Btn>}>{t('gone_text')}</Empty>
      ) : (
        <Show q={{ data: apps.loading ? undefined : list && u, error: error ?? (gone && missed), loading: !error, reload }} lines={8}>
          {(one) => one.programs.length ? <One key={one.id} u={one} catalog={catalog!} profile={profile} known={!!user || !!guest} /> : <Bare u={one} />}
        </Show>
      )}
    </Page>
  );
}

function One({ u, catalog, profile, known }: { u: CatalogUniversity; catalog: Catalog; profile: Profile; known: boolean }) {
  const { user } = useApp();
  const t = useT(places);
  const f = useFmt();
  const { query } = useRoute();
  const wide = useWide();
  const words = useWords(catalog.rates);
  const [telling, setTelling] = useState(false);
  const today = tashkentToday();

  const { options, best } = useMemo(() => {
    const only = { ...catalog, universities: [u] };
    const level = levelOf(profile);
    const order = (l: Level) => (l === level ? -1 : Object.keys(LEVELS).indexOf(l));
    const all = matchAll(only, profile, today, { level: 'all' })[0]?.options ?? [];
    // The list opens the page with the best at the person's own level; so does this page.
    return { options: [...all].sort((a, b) => order(a.program.level) - order(b.program.level)), best: matchAll(only, profile, today)[0]?.best.program.code };
  }, [catalog, u, profile, today]);
  const find = (code: string | null | undefined) => options.find((o) => o.program.code === code);
  const chosen = find(query.get('p')) ?? find(best) ?? options[0];

  const { program } = chosen;
  // A start before the end of school is none: the rules move it on, and it drops out here.
  const starts = openIntakes(program, today, catalog.rules)
    .map(({ term }) => ({ term, ev: evaluate({ profile: { ...profile, goals: { ...profile.goals, term } }, program, university: u, rates: catalog.rates, rules: catalog.rules, today, stats: catalog.stats[statKey(u.id, program.level)] }) }))
    .filter((s) => s.ev.intake?.term === s.term)
    .map((s) => s.ev);
  const ev = starts.find((s) => s.intake!.term === query.get('t')) ?? chosen.ev;
  // The line of the chosen programme speaks of the chosen start, like the answer does.
  const ways = options.map((o) => (o === chosen ? { ...o, ev } : o));

  const student = !user || user.role === 'student';
  const choice: Chosen = { u, program, ev, major: query.get('m') ?? '', known, onTell: () => setTelling(true) };
  const step = useStep(choice);
  const answer = student && (
    <div className="stack g8">
      <Answer {...choice} options={options} words={words} step={wide && step} />
      {known && options.some((o) => o.ev.verdict !== 'info') && <Estimate />}
    </div>
  );
  const costs = <Costs program={program} catalog={catalog} />;
  /** A visitor has no profile to go to: the questions open right here. */
  const ask = (e: MouseEvent) => {
    if (user || !(e.target as Element).closest('a[href^="/profile"]')) return;
    e.preventDefault();
    e.stopPropagation();
    setTelling(true);
  };

  const main = (
    <>
      {/* On a narrow screen the answer stands before the words about the university. */}
      <div className="stack g20"><Head u={u} />{!wide && answer}<About u={u} /></div>
      <div className="stack">
        <Ways options={ways} value={program.code} words={words} plain={!student || !known} />
        {student && <Wishes program={program} starts={starts} ev={ev} major={choice.major} words={words} />}
      </div>
      <Section title={t('needs')} action={!user && known && <button type="button" className="link pl-tap" onClick={choice.onTell}>{t('tell_again')}</button>}>
        <div className="stack" onClickCapture={ask}>
          <Checks ev={ev} who={student && known ? 'you' : 'nobody'} />
          {program.tests_note && <p className="prose muted">{f.text(program.tests_note)}</p>}
        </div>
      </Section>
      {!wide && costs}
      {program.scholarship && <Section title={t('scholarship')}><p className="prose">{f.text(program.scholarship)}</p></Section>}
      <Papers program={program} profile={profile} ev={ev} place={placeOf(u.id, program.code)} />
      <div className="pl-list"><div className="pl-two"><How program={program} profile={profile} /><Dates program={program} ev={ev} /></div></div>
      <Notes u={u} text={program.notes ? f.text(program.notes) : ''} />
      <Sources u={u} program={program} />
      {telling && <Answers one onClose={() => setTelling(false)} />}
    </>
  );
  if (wide) return <div className="with-aside pl-ahead"><aside className="aside"><div className="pl-column stack g32">{answer}{costs}</div></aside><div className="stack g48">{main}</div></div>;
  const door = words.door(ev);
  return (
    <div className="pl-text">
      <div className="stack g32">{main}</div>
      {student && step && (
        <div className={`pl-dock ${user ? '' : 'guest'}`}>
          <p><b>{f.text(program.name)}</b><span className="small muted">{line([door.text, door.left])}</span></p>
          <div>{step}</div>
        </div>
      )}
    </div>
  );
}

/** Our staff may add a university before they know its programmes. */
function Bare({ u }: { u: CatalogUniversity }) {
  const { user } = useApp();
  const t = useT(places);
  const student = !user || user.role === 'student';
  return (
    <div className="stack g32 pl-text">
      <div className="stack g20"><Head u={u} /><About u={u} /></div>
      <Empty icon="hourglass" title={t('no_ways')} action={student && <Btn to={askAt(u.name, !user)}>{t('end_btn')}</Btn>}>{student && t('no_ways_text')}</Empty>
      <Sources u={u} />
    </div>
  );
}

function Head({ u }: { u: CatalogUniversity }) {
  const t = useT(places);
  const f = useFmt();
  return (
    <div className="pl-head">
      <Tile word={u.slug} size={128} />
      <div className="stack g4">
        {u.name_local && u.name_local.toLowerCase() !== u.name.toLowerCase() && <p className="h3">{u.name_local}</p>}
        <p className="pl-where"><Flag country={u.country} />{u.city}, {f.country(u.country)}</p>
        {u.kind && <p>{t(`kind_${u.kind}`)}</p>}
        {u.qs_rank && <p>{t('rank', { n: u.qs_rank })}</p>}
      </div>
    </div>
  );
}

function About({ u }: { u: CatalogUniversity }) {
  const { user } = useApp();
  const t = useT(places);
  const f = useFmt();
  return (
    <div className="prose">
      <p>{f.text(u.about)}</p>
      <p><a className="link pl-tap" href={u.website} target="_blank" rel="noreferrer">{t('site')}</a></p>
      {user?.role === 'admin' && <Btn kind="line" size="s" icon="pencil-simple" to={`/staff/catalog/${u.id}`}>{t('edit')}</Btn>}
    </div>
  );
}

function Notes({ u, text }: { u: CatalogUniversity; text: string }) {
  const t = useT(places);
  const f = useFmt();
  const flags = (u.flags ?? []).filter((x) => x !== 'visa_restricted');
  const limits = u.flags?.includes('visa_restricted');
  const about = u.accept.note ? f.text(u.accept.note) : '';
  if (!text && !about && !u.flags?.length) return null;
  return (
    <div className="stack">
      {limits && <Banner tone="warn">{t('visa_restricted')}</Banner>}
      {flags.length > 0 && <ul className="stack g8">{flags.map((x) => <li key={x} className="pl-flag"><Icon name="seal-check" />{t(x)}</li>)}</ul>}
      {about && <Words title={t('who_gets_in')} text={about} />}
      {text && <Words title={t('notes')} text={text} />}
    </div>
  );
}
