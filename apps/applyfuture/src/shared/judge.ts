// Can this person apply for this programme today? Every requirement is looked at by itself, and the
// answer is one of three groups:
//   a  – they can apply now: each requirement is confirmed on the official page, and met;
//   b  – they can, by a way that comes with a condition: an interview, the institution's own exam,
//        a language course or a preparatory year first;
//   c  – a step is left, and it says which;
//   no – something the page asks for cannot be got any more (a finished average below the lowest one).
// Whatever is not sure – not told by the person, not said by the page, looked at too long ago –
// keeps a programme out of a and b. No chances are guessed, and gender, nationality and faith play
// no part: citizenship only decides which official requirements apply.
import {
  accredited, gradeNeeded, isMarked, isStale, needOf, programFor,
  type Fact, type Intake, type Program, type Proof, type Requirement, type Route, type RouteKind, type University,
} from './catalog.ts';
import { addDays, addMonths, daysBetween } from './dates.ts';
import { isUpper, TESTS, type Country, type Currency, type DocType, type Section, type TeachLang, type TestKey, type Text3 } from './names.ts';
import { certProblems, gradePercent, SCALES, type Cert, type Profile, type Question, type Scale } from './profile.ts';
import { byPost, cefrOf, certEnds, certValid, closeOf, hasBachelor, inUsd, isOpen, isSilent, openIntakes, pickIntake, postBy, readyFrom, type Rates, type Rules } from './rounds.ts';

/**
 * met – fulfilled, and the page confirms it; way – fulfilled on a condition (see group b);
 * ask – cannot be said yet; lack – missing, and can be got; never – cannot be got any more.
 */
export type State = 'met' | 'way' | 'ask' | 'lack' | 'never';
const RANK: Record<State, number> = { met: 0, way: 1, ask: 2, lack: 3, never: 4 };
export type Group = 'a' | 'b' | 'c' | 'no';
export type CheckKey = 'accreditation' | 'window' | 'papers' | 'education' | 'ordinary' | 'grade' | 'years' | 'language' | 'foreign' | 'funds' | 'age' | 'gap' | 'work' | 'exam' | 'ahead' | 'other' | 'complete';

/** Why we do not rely on what the catalog says. */
export type Doubt =
  /** Entered, but no moderator has compared it with the official page yet. */
  | 'unchecked'
  /** One has, and the page does not say. */
  | 'unsaid'
  /** One has, longer than half a year ago or for a season that is over. */
  | 'old';
export const doubtOf = (p: Proof, today: string): Doubt | null => (p.state === 'unknown' ? (p.at ? 'unsaid' : 'unchecked') : isStale(p, today) ? 'old' : null);

/** The sentence a check is told with; the screens have the words (src/client/i18n/judge.ts). */
export type Why =
  | 'fine' | 'doubt' | 'untold'
  /** Enough for the intake before this one; what this one asks for is not published yet. */
  | 'last'
  // window
  | 'open' | 'rolling' | 'opens' | 'opens_unknown' | 'closes_unknown' | 'soft_passed' | 'closed' | 'no_dates' | 'after_course' | 'last_day'
  // papers
  | 'to_prepare' | 'too_late' | 'post_late'
  // education
  | 'expected' | 'expected_no' | 'finish_first' | 'degree_first' | 'foundation' | 'lyceum' | 'extern'
  // numbers: average, years of school, money, age, years without studies, years of work
  | 'below' | 'near' | 'above'
  // language, one for each way
  | 'cert' | 'cert_low' | 'cert_part_low' | 'cert_parts_untold' | 'cert_day_untold' | 'cert_ended' | 'cert_ends' | 'cert_other' | 'cert_course' | 'cert_none' | 'cert_old' | 'level_only'
  | 'own_exam' | 'interview' | 'interview_no' | 'moi' | 'moi_no' | 'conditional' | 'not_asked' | 'lang_none' | 'course' | 'course_first'
  // held on the spot: not answered yet, or they cannot come
  | 'onsite' | 'onsite_no'
  | 'citizen' | 'parents'
  // a condition in words: not answered yet, or as the person says
  | 'note' | 'agreed' | 'refused';

/** One requirement and how it stands with this person. Only the numbers its sentence needs are there. */
export interface Check {
  key: CheckKey;
  state: State;
  why: Why;
  /** The fact it rests on; null where the catalog has none. */
  proof: Proof | null;
  doubt?: Doubt;
  /** Of `doubt` and `last`: how it would stand if one could rely on the catalog. */
  was?: Why;
  /** Recommended, not a must: it never decides. */
  soft?: true;
  /** What the person has not told yet. */
  question?: Question;
  note?: Text3;
  route?: RouteKind | 'any';
  place?: 'online' | 'onsite';
  /** Of `ahead`: the page says only that it is possible. */
  maybe?: true;
  /** Of money: it is shown after admission only, so nobody is kept from applying. */
  later?: true;
  /** Of a condition in words: so many years at a university come first. */
  transfer?: true;
  /** Of `ahead`: what is still ahead. */
  form?: 'interview' | 'own_exam';
  test?: TestKey;
  /** Of a certificate: only those taken on that day or later, or not longer ago than so many months. */
  since?: string;
  months?: number;
  lang?: TeachLang;
  parts?: Partial<Record<Section, number>>;
  cert?: Cert;
  degree?: 'school' | 'bachelor' | 'master';
  need?: number;
  /** The most that is allowed, where there is such a limit. */
  most?: number;
  /** Of money: in dollars, as `usd` is. */
  have?: number;
  /** The scale of `need`; the person's own average, `have`, is on `own`. */
  scale?: Scale;
  own?: Scale;
  currency?: Currency;
  /** The `need` in dollars. */
  usd?: number;
  day?: string;
  /** By that `day` the papers themselves have to be there, not only the application. */
  post?: true;
  /** That `day` was the last one to post them. */
  marked?: true;
  year?: number;
  docs?: DocType[];
  /** The course or preparatory year of the same institution that comes first, by its code. */
  course?: string;
  /** Of `course_first`: that course by its name, and what keeps this person from it. */
  name?: Text3;
  blocker?: Check;
  /** Of `foreign`: it holds for the parents too, whatever the person has told so far. */
  parents?: true;
  /** Of the language, and of requirements of which one is enough: every way there is, the best first. */
  ways?: Check[];
  /** Only the person can say whether this suits them: what their answer is kept by (Extra.conditions). */
  seal?: string;
}

export type StepKind =
  | 'apply' | 'papers' | 'tell' | 'certificate' | 'learn' | 'practise' | 'letter' | 'finish' | 'foundation' | 'grade' | 'funds' | 'work'
  /** A question only the institution can answer, with the link to ask it. */
  | 'ask_them'
  /** A condition in words: the person says whether it holds. */
  | 'read'
  /** The course that comes first asks for something they do not have: it is on its own page. */
  | 'course'
  | 'wait' | 'next_round';
export interface Step {
  kind: StepKind;
  /** The requirements it is about; their numbers are there. One letter to the institution can ask about several. */
  checks: Check[];
  question?: Question;
  day?: string;
  docs?: DocType[];
}

export interface Judged {
  group: Group;
  /** The programme as it is for citizens of their country and for this start. */
  program: Program;
  intake: Intake | null;
  checks: Check[];
  /** What is left to do, the most useful first; never empty. */
  steps: Step[];
  /** For group b: the way with the condition. */
  via: 'interview' | 'own_exam' | 'conditional' | 'course' | 'foundation' | null;
}
export interface Setting {
  rates: Rates;
  rules: Rules;
  /** The day it is in the country of the institution. */
  today: string;
  /** Papers that are here already, whatever the questionnaire was told. */
  here?: DocType[];
  /** How this person stands with the courses a conditional admission leads through, by their codes (judgeAll). */
  courses?: Record<string, { name: Text3; worst: Check }>;
}
/** The setting for the programmes of one institution, known by its slug. */
interface At extends Setting { slug: string }

/**
 * What the answer to a condition in words is kept by: the institution and the wording. When the wording changes the
 * person is asked again, and what they said of one institution is no answer for another.
 */
export function sealOf(slug: string, note: Text3 | undefined): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (const letter of `${slug}\n${note?.en || note?.uz || note?.ru || ''}`) {
    const n = letter.codePointAt(0)!;
    a = Math.imul(a ^ n, 2654435761);
    b = Math.imul(b ^ n, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(4, '0');
}

const NEED: Record<Program['level'], 'school' | 'bachelor' | 'master'> = { language: 'school', foundation: 'school', college: 'school', bachelor: 'school', master: 'bachelor', phd: 'master' };
/** The state of a check whose fact may be in doubt: then nothing is met any more. */
function settle(check: Check, fact: Pick<Fact, 'proof' | 'note'> | null, today: string): Check {
  const doubt = fact && doubtOf(fact.proof, today);
  const out = { ...check, ...(fact?.note ? { note: fact.note } : {}) };
  if (!doubt) return out;
  const good = check.state === 'met' || check.state === 'way';
  return { ...out, doubt, ...(good ? { state: 'ask' as const, why: fact.proof.term ? ('last' as const) : ('doubt' as const), was: check.why } : {}) };
}
/** Told as «I don't know», or not told at all. */
const untold = (key: CheckKey, proof: Proof, question: Question): Check => ({ key, state: 'ask', why: 'untold', proof, question });

// --- one requirement after the other ---------------------------------------

function windowOf(i: Intake | null, today: string): Check {
  const base = { key: 'window' as const, proof: i?.proof ?? null };
  // Entered, but not compared yet: they may be taking applications already, so nobody is told that the days are not out.
  if (i && isSilent(i) && doubtOf(i.proof, today) === 'unchecked') return { ...base, state: 'ask', why: 'doubt', doubt: 'unchecked' };
  if (!i || isSilent(i)) return { ...base, state: 'ask', why: 'no_dates' };
  const close = closeOf(i, today);
  const say = (state: State, why: Why, day?: string | null): Check => ({ ...base, state, why, ...(day ? { day } : {}) });
  const doubt = doubtOf(i.proof, today);
  if (!isOpen(i, today)) return { ...say('lack', 'closed', i.close && i.close < today ? i.close : null), ...(doubt ? { doubt } : {}) };
  if (i.open && i.open > today) return { ...say('lack', 'opens', i.open), ...(doubt ? { doubt } : {}) };
  const now =
    i.rolling && !i.close ? say('met', 'rolling')
    : i.soft && i.close && i.close < today ? say('ask', 'soft_passed', i.close)
    : !i.open && !i.rolling ? say('ask', 'opens_unknown', close)
    : !close ? say('ask', 'closes_unknown')
    // It may be over at noon: the hour is in the note, if the page tells it.
    : close === today && !i.soft ? say('ask', 'last_day', close)
    : say('met', 'open', close);
  return settle(now, i, today);
}

/** The papers to apply with. Whoever writes a letter themselves sends it, and our staff fill in the forms. */
export const papersFor = (p: Pick<Program, 'docs'>): DocType[] => [
  ...new Set(p.docs.filter((d) => d.required && !d.later && !d.direct && d.type !== 'application_form' && d.type !== 'consent_form').map((d) => d.type)),
];
function papers(program: Program, i: Intake | null, p: Profile, s: Setting): Check {
  const docs = papersFor(program);
  const doubts = program.docs.filter((d) => d.required && !d.later && d.proof && doubtOf(d.proof, s.today));
  // What is simply not known weighs more than what is known of the intake before.
  const doubtful = program.unlisted?.[0] ?? doubts.find((d) => !d.proof!.term) ?? doubts[0];
  const proof = (doubtful ?? program.docs.find((d) => d.proof))?.proof ?? null;
  const base = { key: 'papers' as const, proof };
  if (!program.docs.length && !doubtful) return { ...base, state: 'ask', why: 'doubt', doubt: 'unchecked' };
  const missing = docs.filter((d) => !p.extra.ready?.includes(d) && !s.here?.includes(d));
  const close = i && closeOf(i, s.today);
  // Where the papers themselves have to be there in time, a courier needs a week of it.
  const post = byPost(program);
  const by = post ? i?.docs_by : null;
  const day = by || close;
  const marked = !!i?.postmark && !!i.docs_by;
  const late = !!day && missing.length > 0 && daysBetween(s.today, day) < s.rules.prep_days + (post && !(by && marked) ? s.rules.post_days : 0);
  // Ready or not: no courier brings them there in time any more.
  const sent = i && isOpen(i, s.today) ? postBy(program, i, s.today, s.rules) : null;
  const check: Check =
    sent && sent < s.today ? { ...base, state: 'lack', why: 'post_late', docs: missing, day: i!.docs_by ?? close!, ...(marked ? { marked: true as const } : i!.docs_by ? { post: true as const } : {}) } :
    late && p.extra.ready === null ? { ...base, state: 'ask', why: 'untold', question: 'ready', docs: missing, day }
    : late ? { ...base, state: 'lack', why: 'too_late', docs: missing, day, ...(by ? { post: true as const } : {}) }
    : missing.length ? { ...base, state: 'met', why: 'to_prepare', docs: missing }
    : { ...base, state: 'met', why: 'fine' };
  // However many are known: the list has a gap, and only the institution can fill it.
  if (program.unlisted) return { ...check, doubt: doubtOf(proof!, s.today) ?? 'unsaid', ...(doubtful!.note ? { note: doubtful!.note } : {}), ...(check.state === 'met' ? { state: 'ask', why: 'doubt', was: check.why } : {}) };
  return settle(check, doubtful?.proof ? { proof: doubtful.proof } : null, s.today);
}

function education(program: Program, i: Intake | null, p: Profile, s: Setting): Check {
  const row = needOf(program, 'education');
  const need = row?.value?.need ?? NEED[program.level];
  const rule = row?.value?.rule;
  const base = { key: 'education' as const, proof: row?.proof ?? null, degree: need };
  const out = (state: State, why: Why, more: Partial<Check> = {}) => settle({ ...base, state, why, ...more }, row ?? { proof: program.checked }, s.today);
  // The level alone tells what one needs, but not that this is all.
  const unsure = row ? (doubtOf(row.proof, s.today) ?? 'unsaid') : doubtOf(program.checked, s.today) ? 'unchecked' : 'unsaid';
  const good = (): Check => (row?.value ? out('met', 'fine') : { ...base, state: 'ask', why: 'doubt', doubt: unsure });
  const told = p.school.finished !== null || p.school.end_year !== null || !!p.uni;
  if (!told) return { ...base, state: 'ask', why: 'untold', question: 'education' };
  if (need !== 'school') {
    if (need === 'bachelor' && hasBachelor(p)) return good();
    const right = p.uni && (p.uni.degree === need || p.uni.degree === 'master');
    if (p.uni && !p.uni.degree) return { ...base, state: 'ask', why: 'untold', question: 'education' };
    // Where the page does not name the degree, it may take a bachelor's into a doctorate; straight from school nobody gets there.
    if (!right) {
      if (row?.value || !p.uni) return out('never', 'degree_first');
      // Whichever it takes, it is a finished one: who studies on until after the start is not there yet.
      const end = p.uni.finished ? null : finishing(p.uni.end_year);
      return end && (end.why === 'finish_first' || end.why === 'untold') ? end : { ...base, state: 'ask', why: 'doubt', doubt: unsure };
    }
    if (p.uni!.finished) return good();
    return finishing(p.uni!.end_year);
  }
  // A degree proves what school would.
  if (p.uni?.finished) return good();
  if (rule === 'foundation') return p.uni ? out('ask', 'foundation') : out('lack', 'foundation');
  if (rule === 'lyceum') {
    if (!p.school.kind) return { ...base, state: 'ask', why: 'untold', question: 'education' };
    if (p.school.kind === 'school' || p.school.kind === 'extern') return out('lack', 'lyceum');
  }
  return p.school.finished ? good() : finishing(p.school.end_year);

  function finishing(year: number | null): Check {
    if (year === null) return { ...base, state: 'ask', why: 'untold', question: 'end_year' };
    // Schools and universities there finish in June: the first month one can begin elsewhere is July.
    if (i && `${year}-07` > i.term) return out('lack', 'finish_first', { year });
    const { expected } = row?.value ?? {};
    return expected ? out('met', 'expected', { year }) : expected === false ? out('lack', 'expected_no', { year }) : { ...base, state: 'ask', why: 'expected', year };
  }
}

/** The average the application is judged by: of the school, or of the university where one is needed. */
function grade(row: Extract<Requirement, { kind: 'grade' }>, program: Program, p: Profile, s: Setting): Check {
  const base = { key: 'grade' as const, proof: row.proof };
  const out = (state: State, why: Why, more: Partial<Check> = {}) => settle({ ...base, state, why, ...more }, row, s.today);
  if (!row.value) return { ...base, state: 'ask', why: 'doubt', doubt: doubtOf(row.proof, s.today) ?? 'unsaid' };
  const on = row.value.on;
  const min = gradeNeeded(on);
  if (min === null) return out('met', 'fine');
  const e = isUpper(program.level) ? p.uni : p.school;
  const named = e && on[e.scale] !== undefined ? e.scale : (Object.keys(on)[0] as Scale);
  const need = { need: on[named]!, scale: named };
  if (!e || e.grade === null) return { ...untold('grade', row.proof, 'grade'), ...need };
  const have = { ...need, have: e.grade, own: e.scale };
  // Whoever has finished cannot raise it any more.
  if (on[e.scale] !== undefined) return e.grade >= on[e.scale]! ? out('met', 'fine', have) : out(e.finished ? 'never' : 'lack', 'below', have);
  // Between two scales everybody converts a little differently: by the marks themselves, or by simply dividing.
  const exact = gradePercent(e.grade, e.scale);
  if (exact === null) return { ...untold('grade', row.proof, 'grade'), ...need };
  const plain = (e.grade / SCALES[e.scale].max) * 100;
  const least = Math.max(...(Object.entries(on) as [Scale, number][]).map(([k, v]) => Math.max(gradePercent(v, k) ?? 0, (v / SCALES[k].max) * 100)));
  const easiest = Math.min(...(Object.entries(on) as [Scale, number][]).map(([k, v]) => Math.min(gradePercent(v, k) ?? 100, (v / SCALES[k].max) * 100)));
  if (Math.min(exact, plain) >= least) return out('met', 'fine', have);
  // The page names no limit on their own scale: how low it is, only the institution can say.
  return e.finished || Math.max(exact, plain) >= easiest ? out('ask', 'near', have) : out('lack', 'below', have);
}

/** A number against its limits. */
function amount(key: CheckKey, row: Requirement, question: Question, have: number | null, limit: { need?: number; most?: number }, s: Setting, miss: { low: State; high?: State } = { low: 'lack' }): Check {
  const base = { key, proof: row.proof };
  if (!row.value) return { ...base, state: 'ask', why: 'doubt', doubt: doubtOf(row.proof, s.today) ?? 'unsaid' };
  if (have === null) return { ...untold(key, row.proof, question), ...limit };
  const low = limit.need !== undefined && have < limit.need;
  const high = limit.most !== undefined && have > limit.most;
  return settle({ ...base, ...limit, have, state: low ? miss.low : high ? (miss.high ?? 'never') : 'met', why: low ? 'below' : high ? 'above' : 'fine' }, row, s.today);
}

function yearsAtSchool(p: Profile): number | null {
  // School takes eleven years in Uzbekistan; a lyceum or college has taken eleven or twelve.
  const school = p.school.years ?? (p.extra.citizenship === 'UZ' && p.school.kind === 'school' ? 11 : null);
  if (school === null) return null;
  return school + (p.uni?.degree === 'master' ? (p.uni.finished ? 6 : 4) : p.uni?.finished ? 4 : 0);
}

// --- the language ------------------------------------------------------------

/** 0–6, or null while nothing is told of this language: another one says nothing about it. A level somebody gives themselves tells whether a way is worth trying; it never stands for a score. */
export function knows(p: Profile, lang: TeachLang): number | null {
  const own = p.extra.levels[lang];
  const proven = Math.max(0, ...p.certs.filter((c) => TESTS[c.test].lang === lang).map((c) => Math.max(1, cefrOf(c.test, c.score))));
  if (proven || own !== undefined) return Math.max(proven, own ?? 0);
  return null;
}

/** The first and the last day a test can have been on: 'YYYY-MM' or 'YYYY', and never after today. */
function spanOf(when: string, today: string): [string, string] | null {
  const first = when.length === 4 ? `${when}-01-01` : `${when}-01`;
  if (first > today) return null;
  const last = addDays(addMonths(first, when.length === 4 ? 12 : 1), -1);
  return [first, last < today ? last : today];
}
/** `listed`: the exams the page names. */
function certificate(r: Route, listed: (TestKey | undefined)[], i: Intake | null, p: Profile, s: At): Check {
  const test = r.test!;
  const min = r.min!;
  const base: Check = { key: 'language', state: 'lack', why: 'cert_none', route: r.kind, proof: r.proof, test, need: min, lang: TESTS[test].lang || undefined, ...(r.sections ? { parts: r.sections } : {}), ...(r.issued_from ? { since: r.issued_from } : {}), ...(r.max_months ? { months: r.max_months } : {}) };
  if (!p.certs.length && !p.no_certs) return { ...base, state: 'ask', why: 'untold', question: 'certs' };
  const start = i ? (i.start ?? `${i.term}-01`) : s.today;
  // Nobody applies before the doors open; some institutions want it to hold until studies begin.
  const applied = i?.open && i.open > s.today ? i.open : s.today;
  const from = r.to_start && start > s.today ? start : applied;
  /** Up to when it is new enough for this page, whatever its makers say. */
  const newTill = (c: Cert) => (r.max_months && c.date ? addMonths(c.date, r.max_months) : null);
  const isOld = (c: Cert) => !!c.date && ((!!r.issued_from && c.date < r.issued_from) || (newTill(c) ?? applied) < applied);
  const close = i && closeOf(i, s.today);
  const held = p.certs.filter((c) => c.test === test && !Object.keys(certProblems(c, s.today)).length);
  const one = (cert: Cert): Check => {
    const x = { ...base, cert, have: cert.score };
    if (cert.score < min) return { ...x, why: 'cert_low' };
    if (!cert.date && (TESTS[test].years || r.issued_from || r.max_months)) return { ...x, state: 'ask', why: 'cert_day_untold', question: 'certs' };
    const ends = certEnds(cert) ?? undefined;
    if (!certValid(cert, from)) return { ...x, why: 'cert_ended', day: ends };
    if (isOld(cert)) return { ...x, why: 'cert_old', day: cert.date };
    const parts = Object.entries(r.sections ?? {}) as [Section, number][];
    if (parts.some(([k, v]) => cert.sections?.[k] !== undefined && cert.sections[k]! < v)) return { ...x, why: 'cert_part_low' };
    if (parts.some(([k]) => cert.sections?.[k] === undefined)) return { ...x, state: 'ask', why: 'cert_parts_untold', question: 'certs' };
    // Most institutions look at it on the closing day: whether an earlier end matters, only they can say.
    const last = [ends, newTill(cert)].filter((d) => !!d).sort()[0];
    if (last && close && last < close) return { ...x, state: 'ask', why: 'cert_ends', day: last };
    const good: Check = { ...x, state: 'met', why: 'cert', ...(ends ? { day: ends } : {}) };
    if (!(TESTS[test].course || r.only) || !r.note) return good;
    // «Only our own course», «not the ones held online», «Goethe-Zertifikat only»: whether theirs is meant, they have to read.
    const seal = sealOf(s.slug, r.note);
    const said = p.extra.conditions[seal];
    return { ...(said ? good : said === undefined ? { ...x, state: 'ask', why: 'cert_course' } : x), seal };
  };
  const each = held.map((cert): Check => {
    const span = cert.date || !cert.when ? null : spanOf(cert.when, s.today);
    if (!span) return one(cert);
    // Only its month or its year is told: enough where every day of it leads to the same answer. No day is made up of it.
    const [first, last] = span.map((date) => one({ ...cert, date }));
    if (first.state !== last.state || first.why !== last.why) return one(cert);
    const { day: _, ...same } = first;
    return { ...same, cert };
  });
  const best = each.sort((a, b) => RANK[a.state] - RANK[b.state] || b.have! - a.have!)[0];
  if (best && best.state !== 'lack') return best;
  // Lists are seldom complete: an exam that is not on it, of the same language and level, is a question, not a refusal.
  const level = cefrOf(test, min);
  const other = level ? p.certs.find((c) => !listed.includes(c.test) && TESTS[c.test].lang === TESTS[test].lang && cefrOf(c.test, c.score) >= level && certValid(c, from) && !isOld(c) && !Object.keys(certProblems(c, s.today)).length) : null;
  // The page names a level and no exam at all: then theirs is not «off the list», only its score is not told.
  const levelOnly = test.startsWith('cefr_') && !r.only && !listed.some((x) => x && !x.startsWith('cefr_') && TESTS[x].lang === TESTS[test].lang);
  if (other) return { ...base, state: 'ask', why: levelOnly ? 'level_only' : 'cert_other', cert: other, have: other.score };
  return best ?? base;
}

/** The question that stands where the page itself says nothing more of the place. */
const THERE: Text3 = { uz: 'Shaxsan bora olasizmi?', ru: 'Сможете приехать лично?', en: 'Can you be there in person?' };
/** What is held on the spot is a way only for those who say that they can come. */
function onSpot(c: Check, row: Pick<Route, 'place' | 'note'>, code: string, p: Profile, s: At): Check {
  if (row.place !== 'onsite' || c.state !== 'way') return c;
  const seal = row.note ? sealOf(s.slug, row.note) : sealOf(`${s.slug}/${code}`, THERE);
  const said = p.extra.conditions[seal];
  return { ...c, seal, ...(said ? {} : said === undefined ? { state: 'ask', why: 'onsite' } : { state: 'lack', why: 'onsite_no' }) };
}
/** Admitted on condition of a course: that is a way only for those whom the course itself takes. */
function through(c: Check, course: string | undefined, s: At): Check {
  const first = course ? s.courses?.[course] : undefined;
  if (c.state !== 'way' || !first || RANK[first.worst.state] <= RANK.way) return c;
  const { question } = first.worst;
  return { ...c, state: first.worst.state === 'ask' ? 'ask' : 'lack', why: 'course_first', name: first.name, blocker: first.worst, ...(question ? { question } : {}) };
}

function wayOf(r: Route, i: Intake | null, program: Program, p: Profile, s: At): Check {
  const base: Check = { key: 'language', state: 'ask', why: 'doubt', route: r.kind, proof: r.proof };
  // Whichever language it is taught in, where the page names none.
  const langs = r.lang ? [r.lang] : program.teach;
  const listed = program.routes.map((x) => x.test);
  const inOne = (f: (lang: TeachLang) => Check) => langs.map(f).sort((a, b) => RANK[a.state] - RANK[b.state])[0];
  const at = r.place ? { place: r.place } : {};
  const check = ((): Check => {
    switch (r.kind) {
      case 'any': return { ...base, doubt: doubtOf(r.proof, s.today) ?? 'unchecked' };
      case 'none': return { ...base, state: 'met', why: 'not_asked' };
      case 'certificate': return certificate(r, listed, i, p, s);
      case 'conditional': {
        const course = r.course ? { course: r.course } : {};
        if (!r.test) return through({ ...base, state: 'way', why: 'conditional', lang: r.lang ?? langs[0], ...course }, r.course, s);
        const c = certificate(r, listed, i, p, s);
        return c.state === 'met' ? through({ ...c, state: 'way', why: 'conditional', ...course }, r.course, s) : { ...c, ...course };
      }
      case 'moi': {
        const { studied_in } = p.extra;
        const no: Check = { ...base, state: 'lack', why: 'moi_no', lang: langs[0] };
        // Nobody has studied in a language they do not know.
        if (!studied_in) return langs.every((l) => knows(p, l) === 0) ? no : { ...base, why: 'untold', question: 'studied_in', lang: langs[0] };
        const same = langs.includes(studied_in);
        // «Graduates of a Korean department»: into a master's or a doctorate a degree in the language itself counts too, whatever language it was
        // taught in. Whoever has one is no beginner (B1 at least), and only the note tells whether theirs is meant. English is no such case.
        const major = !same && !!r.only && !!r.note && r.lang !== undefined && r.lang !== 'en' && isUpper(program.level);
        const level = major ? knows(p, r.lang!) : 0;
        if (level === null) return { ...base, why: 'untold', question: 'levels', lang: r.lang };
        if (!same && level < 3) return no;
        const yes: Check = { ...base, state: 'met', why: same ? 'moi' : 'agreed', lang: same ? studied_in : r.lang };
        if (!r.only || !r.note) return yes;
        // «Only school», «for at least six years»: whether theirs are the studies that count, they have to read.
        const seal = sealOf(s.slug, r.note);
        const said = p.extra.conditions[seal];
        return { ...(said ? yes : said === undefined ? { ...yes, state: 'ask', why: 'note' } : no), seal };
      }
      case 'own_exam': return inOne((lang) => {
        const level = knows(p, lang);
        return level === null ? { ...base, ...at, why: 'untold', question: 'levels', lang } : level > 0 ? { ...base, ...at, state: 'way', why: 'own_exam', lang } : { ...base, ...at, state: 'lack', why: 'lang_none', lang };
      });
      case 'interview': return inOne((lang) => {
        const ready = p.extra.interview;
        if (ready === null) return { ...base, ...at, why: 'untold', question: 'interview', lang };
        return ready.includes(lang) ? { ...base, ...at, state: 'way', why: 'interview', lang } : { ...base, ...at, state: 'lack', why: knows(p, lang) ? 'interview_no' : 'lang_none', lang };
      });
    }
  })();
  return settle(r.kind === 'own_exam' || r.kind === 'interview' ? onSpot(check, r, program.code, p, s) : check, r, s.today);
}
/** How far it is to go: a certificate of the right kind a little too low, a language already known, one to begin with. */
function farness(c: Check, p: Profile): number {
  if (c.why === 'cert_low' && c.test) return 1 + (c.need! - c.have!) / TESTS[c.test].strong;
  if (c.why === 'cert_ended' || c.why === 'cert_old' || c.why === 'cert_part_low') return 1;
  if (c.why === 'interview_no') return 2;
  if (c.why === 'course_first') return 5;
  if (c.why === 'moi_no' || c.why === 'onsite_no' || c.why === 'refused') return 20;
  const known = (c.lang && knows(p, c.lang)) || 0;
  const level = c.test ? cefrOf(c.test, c.need!) || 3 : 1;
  // Nobody is sent to a course for months where an exam does as well.
  return 3 + 2 * Math.max(0, level - known) + (known ? 0 : 3) + (c.test && TESTS[c.test].course ? 10 : 0);
}
const WAYS: (RouteKind | 'any')[] = ['none', 'certificate', 'moi', 'interview', 'own_exam', 'conditional', 'any'];
/** Of what is open: first a result they hold and only its kind is to be read, then what the person can answer and so settle, then what was enough last time. */
const openness = (c: Check) => (c.why === 'cert_course' ? -1 : c.question && !c.doubt ? 0 : c.why === 'last' ? 1 : c.question ? 2 : 3);

/** The best of several ways, of which one is enough, and all of them. */
function bestOf(list: Check[], p: Profile): Check {
  const ways = list.sort((a, b) =>
    RANK[a.state] - RANK[b.state]
    || (a.state === 'ask' ? openness(a) - openness(b) : a.state === 'lack' ? farness(a, p) - farness(b, p) : 0)
    || WAYS.indexOf(a.route!) - WAYS.indexOf(b.route!));
  return { ...ways[0], ways };
}

function language(program: Program, i: Intake | null, p: Profile, s: At): Check {
  if (!program.routes.length) return { key: 'language', state: 'ask', why: 'doubt', doubt: 'unchecked', proof: null, ways: [] };
  return bestOf(program.routes.map((r) => wayOf(r, i, program, p, s)), p);
}

// --- all of it ----------------------------------------------------------------

/** By how much a sum may miss the one asked for while only the rate decides. */
const RATE_MOVES = 0.05;

function rest(program: Program, country: Country, i: Intake | null, p: Profile, s: At): Check[] {
  const start = i ? (i.start ?? `${i.term}-01`) : s.today;
  /** The bank's paper goes in after admission. */
  const bank = program.docs.filter((d) => d.type === 'bank_statement' && d.required);
  const later = bank.length > 0 && bank.every((d) => d.later);
  /** Requirements of which one is enough. */
  const groups = new Map<string, Check[]>();
  const alone = program.needs.flatMap((row): Check[] => {
    const one = ((): Check | null => {
      const vague = (key: CheckKey): Check => ({ key, state: 'ask', why: 'doubt', doubt: doubtOf(row.proof, s.today) ?? 'unsaid', proof: row.proof });
      switch (row.kind) {
        case 'education': case 'contest': case 'women': return null;
        // Still ahead of them, and nobody can pass it beforehand.
        case 'interview': {
          if (!row.value) return row.soft ? null : vague('ahead');
          const { place } = row.value;
          const form = row.value.form === 'exam' ? 'own_exam' : 'interview';
          const it: Check = { key: 'ahead', state: 'way', why: form, form, proof: row.proof, ...(place ? { place } : {}) };
          // One that is only possible is ahead all the same; but nobody has to answer for it or to ask.
          if (row.soft) return { ...it, maybe: true, ...(row.note ? { note: row.note } : {}) };
          return settle(onSpot(it, { place, note: row.note }, program.code, p, s), row, s.today);
        }
        case 'grade': return grade(row, program, p, s);
        case 'ordinary': {
          if (!row.value) return vague('ordinary');
          const { kind, finished } = p.school;
          if (!kind) return untold('ordinary', row.proof, 'education');
          const it = { key: 'ordinary' as const, proof: row.proof };
          // Over is over; whoever is still at it can go to an ordinary school yet.
          return settle(kind !== 'extern' ? { ...it, state: 'met', why: 'fine' } : { ...it, state: finished ? 'never' : 'lack', why: 'extern' }, row, s.today);
        }
        case 'years': return row.value ? years(row, row.value.min, row.value.foundation) : vague('years');
        case 'funds': {
          if (!row.value) return vague('funds');
          const usd = inUsd(row.value.amount, row.value.currency, s.rates);
          const money = { currency: row.value.currency, need: row.value.amount };
          if (usd === null) return { ...vague('funds'), ...money };
          const c = { ...amount('funds', row, 'savings', p.extra.savings, { need: Math.ceil(usd) }, s), ...money, usd };
          if (c.why !== 'below') return c;
          // Shown only once they are admitted: something to have by then, and nothing that is missing today.
          if (later) return { ...c, state: 'ask', why: 'near', later: true };
          // The rate moves from day to day: a sum so close to it is no refusal.
          return row.value.currency !== 'USD' && c.have! >= usd * (1 - RATE_MOVES) ? { ...c, state: 'ask', why: 'near' } : c;
        }
        case 'age': {
          if (!row.value) return vague('age');
          const born = p.person.birth_date;
          const age = born ? Number(start.slice(0, 4)) - Number(born.slice(0, 4)) - (start.slice(5) < born.slice(5) ? 1 : 0) : null;
          return amount('age', row, 'birth', age, { need: row.value.min, most: row.value.max }, s, { low: 'lack', high: 'never' });
        }
        case 'gap': {
          const last = p.uni ? p.uni.end_year : p.school.end_year;
          const gap = p.extra.gap_years ?? (last === null ? null : Math.max(0, Number(start.slice(0, 4)) - last));
          return row.value ? amount('gap', row, 'gap', gap, { most: row.value.max }, s) : vague('gap');
        }
        case 'work': {
          if (!row.value) return vague('work');
          const c = amount('work', row, 'work', p.extra.work_years, { need: row.value.years }, s);
          // «After the bachelor's», «in this field»: the years alone do not tell whether theirs are the ones that are meant.
          if (c.why !== 'fine' || !row.note) return c;
          const seal = sealOf(s.slug, row.note);
          const said = p.extra.conditions[seal];
          return { ...c, seal, ...(said === undefined ? { state: 'ask', why: 'note' } : said ? { why: 'agreed' } : { state: 'lack', why: 'refused' }) };
        }
        case 'foreign': {
          if (!row.value) return vague('foreign');
          const { citizenship, parents } = p.extra;
          if (!citizenship) return { ...untold('foreign', row.proof, 'citizenship'), ...(row.value.parents && { parents: true }) };
          if (citizenship === country) return settle({ key: 'foreign', state: 'never', why: 'citizen', proof: row.proof }, row, s.today);
          if (row.value.parents && !parents) return untold('foreign', row.proof, 'parents');
          return settle({ key: 'foreign', state: row.value.parents && parents === 'other' ? 'ask' : 'met', why: row.value.parents ? 'parents' : 'fine', proof: row.proof }, row, s.today);
        }
        case 'exam': {
          if (!row.value) return vague('exam');
          const c = certificate({ kind: 'certificate', test: row.value.test, min: row.value.min, issued_from: row.value.issued_from, proof: row.proof }, [row.value.test], i, p, s);
          return settle({ ...c, key: 'exam' }, row, s.today);
        }
        case 'other': {
          const it = { key: 'other', proof: row.proof, seal: sealOf(s.slug, row.note) } as const;
          const said = p.extra.conditions[it.seal];
          // Straight from school there are no years to bring along yet; a college may be one that counts.
          if (said === undefined && row.group === 'transfer' && !p.uni && p.school.kind !== 'college' && (p.school.finished !== null || p.school.end_year !== null)) return settle({ ...it, state: 'lack', why: 'refused', transfer: true }, row, s.today);
          if (said === undefined) return { ...it, state: 'ask', why: 'note', note: row.note };
          return settle({ ...it, ...(said ? { state: 'met', why: 'agreed' } : { state: 'lack', why: 'refused' }) }, row, s.today);
        }
      }
    })();
    if (!one) return [];
    const mine: Check = row.soft && !one.maybe ? { ...one, soft: true } : one;
    if (!row.group) return [mine];
    const list = groups.get(row.group);
    if (list) list.push(mine);
    else groups.set(row.group, [mine]);
    return [];
  });
  return [...alone, ...[...groups.values()].map((list) => {
    if (list.length === 1 || list.every((c) => c.soft)) return list.length === 1 ? list[0] : bestOf(list, p);
    return bestOf(list.map(({ soft: _, ...c }) => c), p);
  })];

  function years(row: Requirement, need: number, foundation?: true): Check {
    const have = yearsAtSchool(p);
    const c = amount('years', row, 'education', have, { need }, s);
    // Eleven years where twelve are written: whether that is meant literally, only the institution can say.
    if (c.why !== 'below' || need - have! > 1) return c;
    // Where the page itself says what makes up for the missing year, there is something to do about it.
    return foundation ? { ...c, state: p.uni ? 'ask' : 'lack', why: 'foundation' } : { ...c, state: 'ask', why: 'near' };
  }
}

const ORDER: CheckKey[] = ['foreign', 'education', 'ordinary', 'years', 'grade', 'language', 'exam', 'ahead', 'funds', 'age', 'gap', 'work', 'other', 'papers', 'window', 'complete', 'accreditation'];

function groupOf(checks: Check[]): Group {
  const worst = Math.max(...checks.filter((c) => !c.soft).map((c) => RANK[c.state]));
  return worst === RANK.never ? 'no' : worst >= RANK.ask ? 'c' : worst === RANK.way ? 'b' : 'a';
}

/** What to do about one requirement. */
function stepOf(c: Check): Step {
  const step = (kind: StepKind, more: Partial<Step> = {}): Step => ({ kind, checks: [c], ...more });
  if (c.question) return step('tell', { question: c.question });
  if (c.why === 'note' || c.why === 'cert_course' || c.why === 'onsite') return step('read');
  if (c.why === 'course_first') return step('course');
  if (c.transfer) return step('finish');
  // Nothing to ask: they will publish the days, and we will look again.
  if (c.why === 'no_dates') return step('next_round');
  if (c.state === 'ask' || (c.state === 'never' && c.why !== 'degree_first')) return step('ask_them');
  switch (c.why) {
    case 'opens': return step('wait', { day: c.day });
    case 'closed': return step('next_round');
    case 'too_late': case 'post_late': return step('papers', { docs: c.docs, day: c.day });
    case 'finish_first': case 'expected_no': case 'degree_first': return step('finish');
    case 'foundation': case 'lyceum': return step('foundation');
    case 'lang_none': return step('learn');
    case 'interview_no': return step('practise');
    case 'moi_no': return step('letter');
    case 'onsite_no': case 'refused': return step('ask_them');
  }
  if (c.key === 'language' || c.key === 'exam') return step('certificate');
  return step(c.key === 'grade' || c.key === 'funds' || c.key === 'work' ? c.key : 'ask_them');
}
/** What is missing comes before what is merely not told, then what only others can answer; the calendar last. */
const EASE: Record<StepKind, number> = {
  certificate: 1, practise: 1, learn: 1, letter: 1, funds: 2, work: 3, grade: 3, foundation: 3, finish: 3, course: 3, papers: 4, tell: 5, read: 6, ask_them: 7, wait: 8, next_round: 9, apply: 10,
};

function stepsFor(group: Group, checks: Check[]): Step[] {
  const open = checks.filter((c) => !c.soft && RANK[c.state] >= RANK.ask);
  if (group === 'a' || group === 'b') {
    const todo = checks.find((c) => c.key === 'papers')?.docs ?? [];
    return [...(todo.length ? [{ kind: 'papers' as const, checks: [], docs: todo }] : []), { kind: 'apply', checks: [] }];
  }
  // Where something cannot be got any more, nothing else is worth the trouble.
  const last = open.filter((c) => c.state === 'never');
  // Until the next intake is published there is nobody to ask what it will want: it comes with the days.
  const waits = open.some((c) => c.why === 'no_dates' || c.why === 'closed');
  const must = last.length ? last : waits ? open.filter((c) => c.why !== 'last') : open;
  // One answer may settle several requirements, and one letter may ask about several.
  const one = new Map<string, Step>();
  for (const step of must.map(stepOf)) {
    const key = step.kind === 'tell' ? `tell:${step.question}` : step.kind === 'ask_them' || step.kind === 'read' || step.kind === 'foundation' ? step.kind : `${step.kind}:${step.checks[0].key}`;
    const same = one.get(key);
    if (same) same.checks.push(...step.checks);
    else one.set(key, step);
  }
  return [...one.values()].sort((a, b) => EASE[a.kind] - EASE[b.kind]);
}
/** The condition of one requirement that is met on a condition. */
export const conditionOf = (way: Check): NonNullable<Judged['via']> =>
  way.key === 'education' || way.key === 'years' ? 'foundation' : way.why === 'interview' || way.why === 'own_exam' || way.why === 'conditional' ? way.why : 'course';
const viaOf = (checks: Check[]): Judged['via'] => {
  const way = checks.find((c) => c.state === 'way');
  return way ? conditionOf(way) : null;
};
const verdict = (program: Program, intake: Intake | null, list: Check[]): Judged => {
  const checks = [...list].sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
  const group = groupOf(checks);
  return { group, program, intake, checks, steps: stepsFor(group, checks), via: group === 'b' ? viaOf(checks) : null };
};

type Place = Pick<University, 'country' | 'accreditations' | 'slug'>;
/** For one start of one programme. */
function judgeFor(base: Program, i: Intake | null, place: Place, p: Profile, setting: Setting): Judged {
  const s: At = { ...setting, slug: place.slug };
  const program = programFor(base, p.extra.citizenship, i?.term);
  const proof = accredited(place, s.today)?.proof ?? null;
  const known: Check = { key: 'accreditation', state: proof ? 'met' : 'ask', why: proof ? 'fine' : 'doubt', proof };
  const whole: Check = { key: 'complete', state: 'met', why: 'fine', proof: program.checked };
  return verdict(program, i, [
    education(program, i, p, s), language(program, i, p, s), ...rest(program, place.country, i, p, s), papers(program, i, p, s), windowOf(i, s.today),
    settle(whole, { proof: program.checked }, s.today), settle(known, proof && { proof }, s.today),
  ]);
}
const GROUPS: Group[] = ['a', 'b', 'c', 'no'];
/** The time left is too short for the papers, and they are not all that is missing. */
const isLate = (j: Judged) => Number(j.checks.some((c) => (c.why === 'too_late' || c.why === 'post_late') && (j.steps.length > 1 || !!c.doubt)));
/** Requirements they do not meet; the calendar is none, nor are papers for which the time is short. */
const lackOf = (j: Judged) => j.checks.filter((c) => !c.soft && c.state === 'lack' && c.key !== 'window' && c.why !== 'too_late').length;
/** A start of which no day is known yet, or that is over. */
const isDark = (j: Judged) => Number(j.checks.some((c) => c.key === 'window' && (c.why === 'no_dates' || c.why === 'closed' || c.why === 'doubt')));
/** For somebody who lacks nothing a start with days comes before one without: of that one less is known, and so it looks shorter. */
export const better = (a: Judged, b: Judged) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || lackOf(a) - lackOf(b) || (lackOf(a) ? 0 : isDark(a) - isDark(b)) || a.steps.length - b.steps.length || isLate(a) - isLate(b);

const monthNo = (term: string) => Number(term.slice(0, 4)) * 12 + Number(term.slice(5, 7));
/** For the start that suits this person best: the one they want where there is such a one, otherwise the closest to it, or the first that is open. */
export function judge(program: Program, place: Place, p: Profile, s: Setting): Judged {
  const own = programFor(program, p.extra.citizenship);
  const from = readyFrom(own, p);
  const open = openIntakes(own, s.today, s.rules);
  const later = open.filter((i) => i.term >= from);
  const { term } = p.goals;
  const wanted = later.filter((i) => i.term === term);
  if (term) later.sort((a, b) => Math.abs(monthNo(a.term) - monthNo(term)) - Math.abs(monthNo(b.term) - monthNo(term)));
  const list = wanted.length ? wanted : later.length ? later : [pickIntake(own, s.today, s.rules, p.goals.term, from)];
  return list.map((i) => judgeFor(program, i, place, p, s)).reduce((best, x) => (better(x, best) < 0 ? x : best));
}

/** Two programmes for different kinds of school certificate are never for one person. */
export const apart = (a: Pick<Program, 'needs'>, b: Pick<Program, 'needs'>) => (isMarked(a, 'direct') && isMarked(b, 'indirect')) || (isMarked(a, 'indirect') && isMarked(b, 'direct'));
/**
 * Does the language course of the same institution stand for the certificate? Only where the page says so: finished courses count, it
 * admits on condition of a course (of this one, or it names none), or it tests the language itself. A King Sejong Institute is not theirs.
 * A course of a few weeks brings nobody that far, unless the page names that very one.
 */
export const takesOwn = (p: Pick<Program, 'routes' | 'teach' | 'needs'>, course: Pick<Program, 'code' | 'teach' | 'needs'>, relies: (r: Route) => boolean): boolean =>
  !apart(p, course) && p.routes.some((r) => relies(r) && (r.kind === 'conditional' && r.course ? r.course === course.code : !isMarked(course, 'short') && (r.test === 'ko_course' || r.kind === 'own_exam' || r.kind === 'conditional'))
    && (r.lang ? [r.lang] : r.test ? [TESTS[r.test].lang] : p.teach).some((l) => course.teach.includes(l as TeachLang)));

/**
 * All programmes of one institution. Where only the language or the preparatory year is missing and the
 * institution itself offers it, and it can be begun now, that is a way too: first the course, then the degree.
 */
export function judgeAll(u: Pick<University, 'country' | 'accreditations' | 'slug' | 'programs'>, p: Profile, s: Setting): Judged[] {
  const through = new Set(u.programs.flatMap((x) => [x.routes, ...Object.values(x.only ?? {}).map((o) => o?.routes ?? [])].flat().flatMap((r) => (r.kind === 'conditional' && r.course ? [r.course] : []))));
  // Its days and papers are for later; whether it takes this person at all is for now.
  const courses = Object.fromEntries(u.programs.filter((x) => through.has(x.code)).map((x) => {
    const own = judge(x, u, p, s).checks.filter((c) => !c.soft && c.key !== 'window' && c.key !== 'papers');
    return [x.code, { name: x.name, worst: own.reduce((a, b) => (RANK[b.state] > RANK[a.state] ? b : a)) }];
  }));
  const all = u.programs.map((program) => judge(program, u, p, { ...s, courses }));
  const now = all.filter((j) => j.group === 'a' || j.group === 'b');
  return all.map((j) => {
    if (j.group !== 'c' || j.program.level === 'language' || j.program.level === 'foundation') return j;
    const lang = j.checks.find((c) => c.key === 'language')!;
    const course = lang.state === 'lack' ? now.find((x) => x.program.level === 'language' && takesOwn(j.program, x.program, (r) => !doubtOf(r.proof, s.today))) : undefined;
    // A rule nobody can rely on any more opens no way either.
    const short = j.checks.filter((c) => !c.soft && !c.doubt && c.state === 'lack' && ((c.key === 'education' && (c.why === 'foundation' || c.why === 'lyceum')) || (c.key === 'years' && c.why === 'foundation')));
    const year = short.length ? now.find((x) => x.program.level === 'foundation') : undefined;
    if (!course && !year) return j;
    const first = (x: Judged) => ({ course: x.program.code });
    const checks = j.checks.map((c): Check =>
      c === lang && course ? { ...c, state: 'way', why: 'course', ...first(course) }
      : year && short.includes(c) ? { ...c, state: 'way', ...first(year) }
      // Which papers it wants stays unknown, whenever they apply.
      : c.key === 'papers' && c.doubt && c.day ? { key: c.key, state: 'ask', why: c.proof?.term ? 'last' : 'doubt', was: 'fine', doubt: c.doubt, proof: c.proof, ...(c.note ? { note: c.note } : {}) }
      // Who takes the course first applies for a later start: today's closing day is not theirs.
      : c.key === 'window' || (c.key === 'papers' && !!c.day) ? { key: c.key, state: 'met', why: 'after_course', proof: c.proof }
      : c);
    return verdict(j.program, j.intake, checks);
  });
}

/** How much is left to do, to put the shortest way first; it orders the list and is never shown as a number. */
export function effortOf(j: Judged, p: Profile): number {
  const weight: Record<StepKind, number> = { apply: 0, papers: 1, tell: 1, read: 1, ask_them: 3, wait: 2, practise: 3, letter: 4, next_round: 5, funds: 6, learn: 9, work: 9, grade: 8, foundation: 8, finish: 9, course: 6, certificate: 0 };
  return j.steps.reduce((sum, x) => sum + (x.kind === 'certificate' ? 2 + farness(x.checks[0], p) : weight[x.kind]), 0);
}
