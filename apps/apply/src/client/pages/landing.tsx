// The first page for visitors: three questions, and beside them a wall with one tile for every
// university there is. The ones that fit get their glaze while the answers come.
import { memo, startTransition, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { tashkentToday } from '../../shared/dates';
import { yearlyUsd, type Verdict } from '../../shared/match';
import { isUpper, type Country, type Level, type TestKey } from '../../shared/names';
import { cleanProfile, emptyProfile, SCALES, type Profile, type School } from '../../shared/profile';
import { levelOf, tally, unlocks, type Match } from '../../shared/suggest';
import type { Catalog, CatalogUniversity } from '../../shared/types';
import { ApiError } from '../api';
import { useApp, useFmt, useT } from '../context';
import { useAction } from '../data';
import { desktop } from '../desktop';
import { forgetGuest, tellGuest, useGuest, type Answers } from '../guest';
import { landing } from '../i18n/landing';
import { inApp } from '../install';
import { useMatches } from '../matches';
import { useWords, whole } from '../places/words';
import { Link } from '../router';
import { Banner, Btn, Choice, ErrorLine, Estimate, Flag, Fold, Row, Rows, Section, Signal, Skeleton, Tick } from '../ui/kit';
import { Steps } from '../ui/line';
import { useMedia } from '../ui/media';
import { Tile } from '../ui/tile';
import '../css/landing.css';
import '../css/places.css'; // the look of the sheet for a certificate: if it came only with the sheet, one failed try would leave it out for good

const FITS: Verdict[] = ['safe', 'good', 'hard', 'wait'];
/** The wall stands beside the questions, as in landing.css. */
const BESIDE = '(min-width: 720px) and (min-height: 480px)';

// --- what the visitor has told -------------------------------------------

const LEVELS: Level[] = ['language', 'bachelor', 'master'];
const MARKS = [5, 4.5, 4, 3.5, 3];
const CERTS: [TestKey, number][] = [['ielts', 5.5], ['ielts', 6.5], ['topik', 3], ['topik', 4]];
/**
 * «Another certificate» was the answer, and not yet which one. It is noted in what this device keeps
 * of the answers (guest.ts): so it goes with them when they are deleted elsewhere or move to a profile.
 */
const KEPT = 'apply_guest';
let other = false;
function saidOther(): boolean {
  try {
    return !!JSON.parse(localStorage.getItem(KEPT) ?? '{}').other;
  } catch {
    return other; // nothing can be kept here: it counts while the page is open, as the answers do
  }
}
/** After every `tellGuest`, which writes the answers anew. */
function sayOther(on: boolean) {
  other = on;
  try {
    const kept = on && localStorage.getItem(KEPT);
    if (kept) localStorage.setItem(KEPT, JSON.stringify({ ...JSON.parse(kept), other: true }));
  } catch {
    // As above.
  }
}

function read(guest: Profile | null) {
  const level = guest?.goals.level ?? '';
  const from = guest && (isUpper(level) ? guest.uni : guest.school);
  const cert = guest?.certs[0];
  const held = cert ? `${cert.test} ${cert.score}` : guest?.no_certs ? 'none' : guest && saidOther() ? 'other' : '';
  return { level, from, cert, held, left: [level, from?.grade != null, held].filter((x) => !x).length };
}
type Told = ReturnType<typeof read>;

/** The mark asked for stands in a diploma: until somebody says otherwise, we count for a person who has one. */
function assume(p: Profile): Profile {
  const upper = isUpper(levelOf(p));
  if ((upper ? p.uni : p.school)?.finished != null) return p;
  return cleanProfile(upper ? { uni: { degree: p.goals.level === 'phd' ? 'master' : 'bachelor', finished: true } } : { school: { finished: true } }, p);
}

export default function Landing() {
  const { online } = useApp();
  const t = useT(landing);
  const now = useGuest();
  // The pressed answer shows at once, the wall follows when the sums are done.
  const guest = useDeferredValue(now);
  const told = read(guest);
  const { list, catalog: come, error, reload } = useMatches({}, useMemo(() => assume(guest ?? emptyProfile()), [guest]));
  const catalog = useDeferredValue(come); // so many tiles take a moment: the questions stay quick meanwhile
  const said = useRef<HTMLDivElement>(null);
  const after = useRef<HTMLDivElement>(null);
  const wide = useMedia(BESIDE);
  const plan = usePlan(catalog?.universities.length ?? USUAL, wide);
  useEffect(() => {
    document.title = `${t('title')} — Atlant Apply`;
  }, [t]);

  // On a phone the wall is below: the last answer brings it into view, and one sees it change.
  // Not «another certificate»: the button to tell which one stands right under it.
  const before = useRef(told);
  useEffect(() => {
    const { left, held } = before.current;
    before.current = told;
    if (wide || told.left || (told.held === held ? !left : told.held === 'other' || !(left || held === 'other'))) return;
    said.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [told.left, told.held, wide]);

  return (
    <div className="la" style={{ '--wall': `${plan.width}px` } as CSSProperties}>
      <div className="la-first">
        <div className="la-ask">
          {!online && <Banner tone="warn" icon="wifi-slash">{t('offline')}</Banner>}
          <h1 className="answer la-title">{t('title')}</h1>
          <Questions guest={now} />
        </div>
        <Wall {...{ catalog, guest, plan, said }} list={told.left < 3 ? list : undefined} busy={now !== guest} onSkip={() => after.current?.focus()}>
          <Count {...{ told, catalog, list, error, reload }} />
        </Wall>
        <div className="la-best" ref={after} tabIndex={-1}>{told.left < 3 && (list ? <Best list={list} level={levelOf(guest!)} wide={wide} /> : !error && <Skeleton lines={6} />)}</div>
      </div>
      <div className="la-more">
        <Way />
        <Where catalog={catalog} failed={!!error} />
        <Asks />
        {!desktop && !inApp() && <div className="la-app"><Section title={t('app')}><div className="stack g16"><p>{t('app_text')}</p><p><Btn kind="line" to="/install">{t('install')}</Btn></p></div></Section></div>}
      </div>
    </div>
  );
}

function Questions({ guest }: { guest: Profile | null }) {
  const t = useT(landing);
  const f = useFmt();
  const { level, from, cert, held, left } = read(guest);
  /** Kept as it is counted here: then the list of universities counts the same. */
  const tell = (a: Answers, which = held === 'other') => {
    tellGuest(assume(cleanProfile(a, guest ?? emptyProfile())));
    sayOther(which);
  };
  const study = (some: Partial<School>) => tell(isUpper(level) ? { uni: { degree: level === 'phd' ? 'master' : 'bachelor', ...some } } : { school: some });
  // School ends in June: after that the next one to finish does so a year later.
  const today = tashkentToday();
  const year = from?.end_year ?? Number(today.slice(0, 4)) + (today.slice(5) > '06-30' ? 1 : 0);

  // Something else may have been told in the list of universities: then it is shown here too.
  const levels = LEVELS.includes(level as Level) || !level ? LEVELS : [...LEVELS, level];
  const marks = MARKS.map((x) => ({ value: String(x), label: f.num(x, 1) }));
  const mark = from?.grade == null ? '' : from.scale === '5' ? String(from.grade) : `${from.grade} / ${SCALES[from.scale].max}`;
  if (mark && !marks.some((x) => x.value === mark)) marks.push({ value: mark, label: from!.scale === '5' ? f.num(from!.grade!, 2) : mark });
  const certs = CERTS.map(([test, score]) => ({ value: `${test} ${score}`, label: f.result(test, score) }));
  if (cert && !certs.some((x) => x.value === held)) certs.push({ value: held, label: f.result(cert.test, cert.score) });
  const setCert = (v: string) => {
    const [test, score] = v.split(' ');
    tell({ certs: score ? [{ test: test as TestKey, score: Number(score), date: '', number: '' }] : [], no_certs: v === 'none' }, v === 'other');
  };

  // Any certificate with any score is told on the sheet of the universities, which comes only when it is asked for.
  const act = useAction();
  const [Sheet, setSheet] = useState<ComponentType<{ one: boolean; onClose: () => void }>>();
  const open = () => act.run(async () => {
    const { Answers } = await import('../places/answers').catch(() => { throw new ApiError('network', 0); });
    setSheet(() => Answers);
  });
  const box = useRef<HTMLDivElement>(null);
  const close = () => {
    setSheet(undefined);
    if (guest && !held) tell({}, true); // closed halfway: it is still another one
    // What had opened it is gone once the certificate is told: one goes on from the answer.
    requestAnimationFrame(() => (box.current?.querySelector<HTMLElement>(':checked') ?? box.current?.querySelector('input'))?.focus({ preventScroll: true }));
  };
  return (
    <>
      <Choice label={t('q_level')} options={levels.map((l) => ({ value: l, label: f.level(l) }))} value={level} onChange={(l) => tell({ goals: { level: l }, uni: isUpper(l) ? { degree: 'bachelor' } : null })} />
      <div>
        <Choice label={t(isUpper(level) ? 'q_mark_uni' : 'q_mark')} options={marks.map((m) => ({ ...m, label: <span className="la-mark">{m.label}</span> }))} value={mark} onChange={(v) => study({ grade: Number(v), scale: '5' })} />
        <div className="la-still"><Tick checked={from?.finished === false} onChange={(on) => study(on ? { finished: false, end_year: year } : { finished: true, end_year: null })}><span className="la-thumb">{t('still', { year })}</span></Tick></div>
      </div>
      <div ref={box}>
        <Choice
          label={t('q_cert')} options={[{ value: 'none', label: t('no_cert') }, ...certs, { value: 'other', label: t('other') }]} value={held} onChange={setCert}
          hint={held === 'other' && <Btn kind="quiet" size="s" className="la-which" busy={act.busy} onClick={open}>{t('other_which')}</Btn>}
        />
        <ErrorLine error={act.error} />
      </div>
      <p className="small muted">
        {t('free')} {left < 3 && <button type="button" className="link la-tap" onClick={forgetGuest}>{t('forget')}</button>}
      </p>
      {Sheet && <Sheet one onClose={close} />}
    </>
  );
}

// --- the wall ------------------------------------------------------------

/** How many tiles to leave room for until the catalog has come. */
const USUAL = 56;
/** The head of the public pages. */
const HEAD = 64;

interface Plan { size: number; /** Of the whole wall. */ width: number; grid: string; /** Where the sign is let in: only beside the questions. */ sign?: string }

/** So many places in a line that they fill the room to the pixel: the last ones are one pixel smaller, which nobody sees. */
function line(n: number, size: number, room = n * size) {
  const less = n * size - room;
  return `repeat(${n - less}, ${size}px)${less ? ` repeat(${less}, ${size - 1}px)` : ''}`;
}

/** Under the questions: as wide as the screen, six tiles in a row on a phone. With more room, as many as leave the fewest places empty. */
function under(n: number, w: number): Plan {
  const [least, most] = w < 480 ? [6, 6] : [Math.ceil(w / 90), w / 56];
  const empty = (c: number) => (c - (n % c)) % c;
  let cols = least;
  for (let c = least; c <= most; c++) if (empty(c) < empty(cols)) cols = c;
  const size = Math.ceil(w / cols);
  return { size, width: w, grid: `auto ${line(Math.ceil(n / cols), size)} / ${line(cols, size, w)}` };
}
/** Too small a place for what the sign says: two lines of headline, about 80 letters and a link, in the sizes of landing.css. */
const tight = (x: number, y: number) => x < 250 || y < 2 * Math.min(0.114 * (x - 8), 0.23 * (y - 8)) + 24 * Math.ceil(540 / (x - 48)) + 68;
/**
 * Beside the questions: as high as the window and up to its edge. Of all ways to lay the tiles
 * the one with the largest, that has a place for the sign among them and leaves few empty.
 */
function beside(n: number, w: number, h: number): Plan {
  const room = w - Math.max(380, Math.min(w * 0.36, 640));
  let best = 0;
  let plan = under(n, w);
  for (let rows = 3; rows <= 30; rows++) {
    const size = Math.ceil(h / rows);
    for (let cols = 3; cols * size <= room; cols++) {
      const free = rows * cols - n;
      for (let tall = 1; tall < rows - 1; tall++) {
        for (let wide = Math.min(cols, Math.floor(free / tall)); wide > 0; wide--) {
          const [x, y] = [wide * size, tall * size];
          if (tight(x, y)) break;
          const odd = wide > cols - 2 || x / y < 1.2 || x / y > 4;
          const score = size * (1 - (free - wide * tall) * 0.02) * (odd ? 0.86 : 1);
          if (score <= best) continue;
          best = score;
          plan = { size, width: cols * size, grid: `${line(rows, size, h)} / ${line(cols, size)}`, sign: `${Math.floor((rows - tall) / 2) + 1} / ${Math.floor((cols - wide) / 2) + 1} / span ${tall} / span ${wide}` };
        }
      }
    }
  }
  return plan;
}

/** What the window has inside, without its scroll bar. */
const inside = () => [document.documentElement.clientWidth, document.documentElement.clientHeight].join();
function usePlan(n: number, is: boolean) {
  const [room, setRoom] = useState(inside);
  useLayoutEffect(() => {
    const look = () => setRoom(inside());
    look(); // the scroll bar has come with the page
    window.addEventListener('resize', look);
    return () => window.removeEventListener('resize', look);
  }, []);
  return useMemo(() => {
    const [w, h] = room.split(',').map(Number);
    return is ? beside(n, w, h - HEAD) : under(n, w);
  }, [room, n, is]);
}

/**
 * When each of the fitting ones gets its glaze: one after another, once, and only while somebody
 * can see it. What was told before the page opened is there at once; what no longer fits loses it at once.
 */
function useWave(box: RefObject<HTMLElement | null>, fits: string[], still: boolean) {
  const [turns, setTurns] = useState(new Map<string, number>());
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const eye = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { rootMargin: '0px 0px -20% 0px' });
    eye.observe(box.current!);
    return () => eye.disconnect();
  }, [box]);
  useEffect(() => {
    startTransition(() => setTurns((old) => {
      let i = 0;
      return new Map(fits.filter((slug) => seen || still || old.has(slug)).map((slug) => [slug, old.get(slug) ?? (still ? -20 : i++)]));
    }));
  }, [seen, fits, still]);
  return turns;
}

function Wall({ catalog, list, guest, plan, said, busy, onSkip, children }: {
  catalog: Catalog | undefined;
  /** Nothing as long as nothing has been told. */
  list: Match[] | undefined;
  guest: Profile | null;
  plan: Plan;
  said: RefObject<HTMLDivElement | null>;
  /** An answer has been given that is not counted yet. */
  busy: boolean;
  onSkip: () => void;
  children: ReactNode;
}) {
  const t = useT(landing);
  const f = useFmt();
  const box = useRef<HTMLDivElement>(null);
  const tiles = useMemo(() => [...(catalog?.universities ?? [])].sort((a, b) => a.name.localeCompare(b.name)), [catalog]);
  const verdicts = useMemo(() => new Map(list?.map((m) => [m.university.slug, m.best.ev.verdict])), [list]);
  const fits = useMemo(() => tiles.map((u) => u.slug).filter((slug) => FITS.includes(verdicts.get(slug)!)), [tiles, verdicts]);
  const first = useRef(guest);
  const turns = useWave(box, fits, guest === first.current);

  // The sign names the tile pointed at.
  const [at, setAt] = useState('');
  const point = (e: { target: EventTarget }) => setAt((e.target as Element).closest<HTMLElement>('[data-slug]')?.dataset.slug ?? '');
  const u = plan.sign ? tiles.find((x) => x.slug === at) : undefined;
  const verdict = verdicts.get(at);
  return (
    <div
      ref={box} className="la-wall"
      style={{ gridTemplate: plan.grid, '--tile': `${plan.size}px` } as CSSProperties}
      onPointerOver={(e) => e.pointerType !== 'touch' && point(e)} onPointerLeave={() => setAt('')} onFocus={point} onBlur={() => setAt('')}
    >
      <div ref={said} className="la-sign" style={{ gridArea: plan.sign }} aria-busy={busy}>
        <div className={u ? 'sr' : 'la-say'}>{children}</div>
        {u && (
          <div className="la-say" aria-hidden="true">
            <p className="la-count">{u.name}</p>
            <p className="la-at"><Flag country={u.country} />{u.city}, {f.country(u.country)}</p>
            {verdict && <Signal verdict={verdict} />}
          </div>
        )}
      </div>
      {tiles.length > 0 && <button type="button" className="btn la-skip" onClick={onSkip}>{t('skip')}</button>}
      {tiles.map((x) => {
        const v = verdicts.get(x.slug);
        return <Place key={x.slug} u={x} turn={turns.get(x.slug)} named={!!plan.sign} label={`${x.name}, ${x.city}${v ? `. ${t(`v_${v}`)}` : ''}`} />;
      })}
    </div>
  );
}

const Place = memo(function Place({ u, turn, label, named }: { u: CatalogUniversity; turn: number | undefined; label: string; /** By the sign, when the mouse is over it. */ named: boolean }) {
  return (
    <Link className="la-tile" to={`/u/${u.slug}`} title={named ? undefined : u.name} aria-label={label} data-slug={u.slug} style={{ '--turn': turn } as CSSProperties}>
      <Tile word={u.slug} plain className="la-face" />
      {turn !== undefined && <Tile word={u.slug} className="la-face la-glaze" />}
    </Link>
  );
});

/** The answer in one sentence, what would make it a larger one, and the way to the list. */
function Count({ told, catalog, list, error, reload }: { told: Told; catalog: Catalog | undefined; list: Match[] | undefined; error: unknown; reload: () => Promise<void> }) {
  const t = useT(landing);
  const f = useFmt();
  if (error) {
    return (
      <>
        <ErrorLine error={error} />
        <p><Btn kind="line" size="s" icon="arrow-clockwise" onClick={() => void reload()}>{t('retry')}</Btn></p>
      </>
    );
  }
  const say = (): [string, ...(string | false)[]] => {
    if (!catalog || !list) return [t('coming')];
    const total = catalog.universities.length;
    if (told.left === 3) return [t('wall', { n: total, k: new Set(catalog.universities.map((u) => u.country)).size }), t('wall_text')];
    const n = tally(list);
    const fit = n.safe + n.good + n.hard + n.wait;
    const [key] = unlocks(list);
    return [
      fit ? t('fits', { total, n: fit }) : t(told.left ? 'go_on' : 'none'),
      n.wait > 0 && (n.wait === fit ? t('closed_all') : t('closed', { n: n.wait })),
      // For a language course nobody asks for marks or certificates: nothing is left to say there.
      told.left ? n.info > 0 && fit > 0 && t('left', { n: n.info, k: told.left })
        : key ? t('unlock', { test: whole(f.result(key.test, key.min)), n: key.count })
          : n.info > 0 && t(told.held === 'other' ? 'by_cert' : 'by_more', { n: n.info }),
    ];
  };
  const [title, ...more] = say();
  return (
    <>
      <div className="la-lines" role="status">
        <p className="la-count">{title}</p>
        <p>{more.filter(Boolean).join(' ')}</p>
      </div>
      {list && told.left < 3 && <p><Link className="link la-tap" to="/universities">{t('show_all')}</Link></p>}
    </>
  );
}

function Best({ list, level, wide }: { list: Match[]; level: Level; wide: boolean }) {
  const t = useT(landing);
  const f = useFmt();
  const { door } = useWords(undefined);
  const of = (...is: Verdict[]) => list.filter((m) => is.includes(m.best.ev.verdict)).slice(0, 3);
  // Those of which too little is known are neither good nor close.
  const fit = of(...FITS);
  const best = fit.length ? fit : of('no');
  // Beside the questions the wall is always in sight, and with it the same link on its sign.
  const all = !wide && <Link className="link la-tap la-all" to="/universities">{t('show_all')}</Link>;
  return (
    <>
      {best.length > 0 && <Section title={t(fit.length ? 'best' : 'closest', { n: best.length })} action={all}>
        <Rows>
          {best.map(({ university: u, best: { program, ev } }) => {
            const { text, left } = door(ev);
            return (
              <Row key={u.id} to={`/u/${u.slug}`} lead={<Tile word={u.slug} size={56} />} title={u.name} sub={<span className="la-at"><Flag country={u.country} />{[u.city, f.country(u.country), program.level !== level && f.level(program.level).toLowerCase()].filter(Boolean).join(', ')}</span>}>
                <span className="la-chance"><Signal verdict={ev.verdict} /><span className="row-sub">{[text, left].filter(Boolean).join(', ')}</span></span>
              </Row>
            );
          })}
        </Rows>
        <Estimate />
      </Section>}
      <Btn size="l" className="la-go" to="/register">{t('go')}</Btn>
    </>
  );
}

// --- below, quiet --------------------------------------------------------

function Way() {
  const t = useT(landing);
  return (
    <div className="la-way"><Section title={t('way')}>
      <Steps label={t('way')} steps={(['papers', 'check', 'send', 'review', 'answer', 'place'] as const).map((k) => ({ title: t(`way_${k}`), text: t(`way_${k}_text`) }))} />
    </Section></div>
  );
}

/** Each country of the catalog with what a bachelor's costs there at the least. */
function Where({ catalog, failed }: { catalog: Catalog | undefined; failed: boolean }) {
  const t = useT(landing);
  const f = useFmt();
  const lands = useMemo(() => {
    const by = new Map<Country, { n: number; free: boolean; low: number }>();
    for (const u of catalog?.universities ?? []) {
      const c = by.get(u.country) ?? { n: 0, free: false, low: Infinity };
      c.n++;
      for (const p of u.programs) {
        const usd = p.level === 'bachelor' ? yearlyUsd(p.tuition, p.months, catalog!.rates) : null;
        if (usd && !usd.max) c.free = true;
        else if (usd) c.low = Math.min(c.low, usd.min || usd.max);
      }
      by.set(u.country, c);
    }
    return [...by].sort((a, b) => b[1].n - a[1].n);
  }, [catalog]);
  if (failed) return null;
  return (
    <div className="la-where"><Section title={t('where')}>
      {!catalog ? <Skeleton lines={8} /> : (
        <>
          <p className="small muted">{t('where_note', { day: f.day(catalog.rates_on) })}</p>
          <Rows>
            {lands.map(([country, { n, free, low }]) => (
              <Row
                key={country} to={`/universities?country=${country}`} lead={<Flag country={country} />} title={f.country(country)} sub={t('has', { n })}
                end={(
                  <span className="la-price">
                    {low < Infinity ? <b>{t('from', { x: `≈\u00a0${f.money(low, 'USD')}` })}</b> : !free && <span className="row-sub">{t('no_price')}</span>}
                    {free && <span className="row-sub">{t(low < Infinity ? 'free_too' : 'free_only')}</span>}
                  </span>
                )}
              />
            ))}
          </Rows>
        </>
      )}
    </Section></div>
  );
}

function Asks() {
  const { features } = useApp();
  const t = useT(landing);
  const ask = (key: 'sure' | 'who' | 'missing' | 'answer' | 'where', more?: ReactNode) => <Fold title={t(`ask_${key}`)}><div className="la-open"><p>{t(`ask_${key}_text`)}</p>{more}</div></Fold>;
  const link = (key: 'who' | 'missing', to: string) => <Link className="link la-tap" to={to}>{t(`ask_${key}_more`)}</Link>;
  const also = [features.push && t('ask_answer_push'), features.mail && t('ask_answer_mail')].filter(Boolean).join(' ');
  return (
    <div className="la-asks"><Section title={t('asks')}>
      <div className="la-folds">
        {ask('sure')}
        {ask('who', link('who', '/privacy'))}
        {ask('missing', link('missing', '/register?next=/requests'))}
        {ask('answer', also && <p>{also}</p>)}
        {ask('where')}
      </div>
    </Section></div>
  );
}
