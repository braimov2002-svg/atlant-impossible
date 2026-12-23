// The quick questions of the first page: what level, which proof of the language, where the studies stand and which
// citizenship. What an answer makes worth asking comes right under it. Each is kept and counted at once, and is
// already there when the questionnaire goes on with the rest.
import { useMemo, useState } from 'react';
import { tashkentToday } from '../../shared/dates';
import type { Found } from '../../shared/find';
import { CITIZENSHIPS, LEVELS, TESTS, type Level, type TeachLang, type TestKey } from '../../shared/names';
import { certProblems, SCALES, type Cert, type Profile, type Question, type School, type SelfLevel } from '../../shared/profile';
import { certEnds, certValid } from '../../shared/rounds';
import { marksOf } from '../answers/steps';
import { useApp, useFmt, useT } from '../context';
import type { Answers } from '../guest';
import { answers } from '../i18n/answers';
import { problems } from '../i18n/fields';
import { landing } from '../i18n/landing';
import { NumberField } from '../ui/fields';
import { Choice, DateField, Select, Tick } from '../ui/kit';

interface Asking {
  p: Profile;
  /** Keeps the answer to this question; it takes the place of «I don't know». */
  say: (q: Question, a: Answers) => void;
}

export function Questions({ p, tell, all, open }: {
  p: Profile;
  tell: (a: Answers) => Promise<void>;
  /** Every programme, once the catalog has come: it knows which languages are worth asking about. */
  all: Found[] | undefined;
  /** What the programmes in question still want to know. */
  open: ReadonlySet<Question>;
}) {
  const q = useT(answers);
  const f = useFmt();
  const { unsure, parents } = p.extra;
  const say: Asking['say'] = (question, a) =>
    void tell(unsure.includes(question) ? { ...a, extra: { ...a.extra, unsure: unsure.filter((x) => x !== question) } } : a);
  return (
    <>
      <Choice
        label={q('q_level')} value={p.goals.level || (unsure.includes('level') ? 'dunno' : '')}
        options={[...(Object.keys(LEVELS) as Level[]).map((l) => ({ value: l as Level | 'dunno', label: f.level(l) })), { value: 'dunno', label: q('dunno_yet') }]}
        onChange={(v) => (v === 'dunno' ? void tell({ goals: { level: '' }, extra: { unsure: [...unsure, 'level'] } }) : say('level', { goals: { level: v } }))}
      />
      <div className="qk">
        <Certificates {...{ p, say }} />
        {p.no_certs && <Tongue {...{ p, say, all }} />}
      </div>
      <Studies {...{ p, say }} />
      <div className="qk">
        <Citizenship {...{ p, say }} />
        {/* Only some universities look at it, and an answer given does not vanish. */}
        {(parents || (open.has('parents') && !unsure.includes('parents'))) && (
          <Choice
            label={q('q_parents')} hint={q('parents_why')} value={parents} options={[{ value: 'same', label: q('yes') }, { value: 'other', label: q('no') }]}
            onChange={(v) => say('parents', { extra: { parents: v } })}
          />
        )}
      </div>
    </>
  );
}

// --- the proof of the language ----------------------------------------------

/** What people have most often; any other exam comes through «another one». */
const COMMON: TestKey[] = ['ielts', 'toefl', 'topik'];
/** Few enough scores to choose from; points are typed. */
const few = (test: TestKey) => (TESTS[test].max - TESTS[test].min) / TESTS[test].step < 20;

function Certificates({ p, say }: Asking) {
  const t = useT(landing);
  const q = useT(answers);
  const f = useFmt();
  /** Chosen, with the day but no score yet: the answers keep a certificate only once it has one. */
  const [begun, setBegun] = useState<Partial<Record<TestKey, string>>>({});
  const [other, setOther] = useState(false);
  const here = [...new Set([...p.certs.map((c) => c.test), ...(Object.keys(begun) as TestKey[])])];
  const tests = [...new Set([...COMMON, ...here])];
  const value: string[] = [...(p.no_certs ? ['none'] : []), ...here, ...(other ? ['other'] : [])];
  const begin = (test: TestKey, day = '') => setBegun((old) => ({ ...old, [test]: day }));
  const end = (test: TestKey) => setBegun(({ [test]: _, ...rest }) => rest);

  const choose = (now: string[]) => {
    const flipped = now.find((x) => !value.includes(x)) ?? value.find((x) => !now.includes(x))!;
    const on = now.includes(flipped);
    if (flipped === 'none') {
      setBegun({});
      setOther(false);
      return say('certs', on ? { certs: [], no_certs: true } : { no_certs: false });
    }
    if (p.no_certs) say('certs', { no_certs: false });
    if (flipped === 'other') return setOther(on);
    const test = flipped as TestKey;
    if (on) return begin(test);
    end(test);
    if (p.certs.some((c) => c.test === test)) say('certs', { certs: p.certs.filter((c) => c.test !== test) });
  };
  const change = (test: TestKey, score: number | null, date: string) => {
    const at = p.certs.findIndex((c) => c.test === test);
    if (score === null) {
      begin(test, date);
      if (at >= 0) say('certs', { certs: p.certs.filter((_, i) => i !== at) });
      return;
    }
    end(test);
    const next: Cert = { ...(p.certs[at] ?? { test, number: '' }), score, date };
    say('certs', { certs: at < 0 ? [...p.certs, next] : p.certs.map((c, i) => (i === at ? next : c)) });
  };
  return (
    <>
      <Choice
        many label={q('q_certs')} value={value} onChange={choose}
        options={[{ value: 'none', label: t('no_cert') }, ...tests.map((test) => ({ value: test as string, label: f.test(test) })), { value: 'other', label: t('other_cert') }]}
      />
      {other && (
        <Select
          label={t('which_cert')} value="" options={(Object.keys(TESTS) as TestKey[]).filter((x) => !tests.includes(x)).map((x) => ({ value: x, label: f.test(x) }))}
          onChange={(test) => { setOther(false); begin(test as TestKey); }}
        />
      )}
      {here.map((test) => {
        const cert = p.certs.find((c) => c.test === test);
        return <Result key={test} test={test} score={cert?.score ?? null} day={cert?.date ?? begun[test] ?? ''} onChange={(score, day) => change(test, score, day)} />;
      })}
    </>
  );
}

function Result({ test, score, day, onChange }: { test: TestKey; score: number | null; day: string; onChange: (score: number | null, day: string) => void }) {
  const t = useT(landing);
  const wrong = useT(problems);
  const f = useFmt();
  /** Half of a number is no mistake yet. */
  const [typing, setTyping] = useState(false);
  const { min, max, step, years } = TESTS[test];
  const label = t('score', { test: f.test(test) });
  const today = tashkentToday();
  const bad = score === null ? {} : certProblems({ test, score, date: day }, today);
  const ended = !bad.date && !certValid({ test, date: day }, today);
  return (
    <div className="qk-pair">
      {few(test) ? (
        <Select
          label={label} value={score === null ? '' : String(score)} onChange={(v) => onChange(v ? Number(v) : null, day)}
          options={Array.from({ length: (max - min) / step + 1 }, (_, i) => max - i * step).map((n) => ({ value: String(n), label: f.score(test, n) }))}
        />
      ) : (
        <div onBlur={() => setTyping(false)}>
          <NumberField label={label} whole={step === 1} value={score} error={!typing && bad.score && wrong(bad.score)} onChange={(n) => { setTyping(true); onChange(n, day); }} />
        </div>
      )}
      {years > 0 && <DateField label={t('test_day')} hint={ended ? t('ended', { day: f.day(certEnds({ test, date: day })) }) : !day && t('holds', { n: years })} value={day} error={bad.date && wrong(bad.date)} onChange={(d) => onChange(score, d)} />}
    </div>
  );
}

/** Without a certificate there are other ways in, and they begin with a language one knows. */
function Tongue({ p, say, all }: Asking & { all: Found[] | undefined }) {
  const t = useT(landing);
  const q = useT(answers);
  const f = useFmt();
  const { levels, interview } = p.extra;
  const told = (Object.keys(levels) as TeachLang[]).sort((a, b) => levels[b]! - levels[a]!);
  const [chosen, setChosen] = useState<TeachLang | null>(null);
  const lang = chosen ?? told[0];
  const level = lang && levels[lang];
  // Those the programmes are taught in, the most frequent first.
  const taught = useMemo(() => {
    const n = new Map<TeachLang, number>();
    for (const x of all ?? []) for (const l of x.base.teach) n.set(l, (n.get(l) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).map(([l]) => l);
  }, [all]);
  const shown = [...new Set<TeachLang>([...taught.slice(0, 5), 'en', 'ko', ...(lang ? [lang] : [])])];
  return (
    <>
      <Choice
        label={t('q_lang')} value={level === 0 ? 'none' : (lang ?? '')} options={[...shown.map((l) => ({ value: l as TeachLang | 'none', label: f.upper(f.teach(l)) })), { value: 'none', label: t('no_lang') }]}
        onChange={(v) => {
          setChosen(v === 'none' ? null : v);
          if (v === 'none') say('levels', { extra: { levels: { en: 0 } } });
        }}
      />
      {lang && level !== 0 && (
        <Choice
          label={t('q_well')} hint={q('levels_note')} value={level ? String(level) : ''} options={([1, 2, 3, 4, 5, 6] as const).map((n) => ({ value: String(n), label: q(`lv_${n}`) }))}
          onChange={(n) => {
            setChosen(lang);
            // Whoever has told of several languages keeps the others.
            say('levels', { extra: { levels: { ...(told.length > 1 ? levels : {}), [lang]: Number(n) as SelfLevel } } });
          }}
        />
      )}
      {lang && !!level && (
        <Tick
          checked={!!interview?.includes(lang)} hint={t('interview_hint')}
          onChange={(on) => {
            const rest = (interview ?? []).filter((x) => x !== lang);
            say('interview', { extra: { interview: on ? [...rest, lang] : rest.length ? rest : null } });
          }}
        >
          {t('interview')}
        </Tick>
      )}
    </>
  );
}

// --- the studies and the passport --------------------------------------------

type Stage = 'school' | 'left' | 'uni' | 'bachelor' | 'master';
const stageOf = ({ school, uni }: Profile): Stage | '' =>
  uni ? (uni.finished === false ? 'uni' : (uni.finished && uni.degree) || '') : school.finished === null ? '' : school.finished ? 'left' : 'school';
const MARKS = [5, 4.5, 4, 3.5, 3];

function Studies({ p, say }: Asking) {
  const t = useT(landing);
  const q = useT(answers);
  const f = useFmt();
  const stage = stageOf(p);
  const today = tashkentToday();
  const year = Number(today.slice(0, 4));
  const choose = (s: Stage) => {
    // A year that can no longer be the one goes; the others stay as they were told.
    const until = (part: Pick<School, 'end_year'> | null, done: boolean) => ({ finished: done, end_year: part?.end_year && (done ? part.end_year <= year : part.end_year >= year) ? part.end_year : null });
    say('education', s === 'school' || s === 'left'
      ? { school: until(p.school, s === 'left'), uni: null }
      : { school: until(p.school, true), uni: { degree: s === 'master' ? 'master' : 'bachelor', ...until(p.uni, s !== 'uni') } });
  };
  // Schools end in June: after that the next ones to finish do so a year later.
  const next = year + (today.slice(5) > '06-30' ? 1 : 0);
  const last = p.uni ?? p.school;
  const years = [...new Set([next, next + 1, next + 2, next + 3, ...(last.end_year ? [last.end_year] : [])])].sort();

  const [part] = marksOf(p);
  const from = p[part]!;
  const marks = MARKS.map((x) => ({ value: String(x), label: f.num(x, 1) }));
  // Something else may have been told in the questionnaire: then it stands here too.
  const mark = from.grade === null ? '' : from.scale === '5' ? String(from.grade) : `${from.grade} / ${SCALES[from.scale].max}`;
  if (mark && !marks.some((x) => x.value === mark)) marks.push({ value: mark, label: f.mark(from.grade!, from.scale) });
  return (
    <div className="qk">
      <Choice
        label={t('q_stage')} hint={t('stage_hint')} value={stage} onChange={choose}
        options={(['school', 'left', 'uni', 'bachelor', 'master'] as const).map((s) => ({ value: s, label: t(`st_${s}`) }))}
      />
      {(stage === 'school' || stage === 'uni') && (
        <Choice
          label={q('year_will')} value={last.end_year ? String(last.end_year) : ''} options={years.map((y) => ({ value: String(y), label: y }))}
          onChange={(y) => say('end_year', { [p.uni ? 'uni' : 'school']: { end_year: Number(y) } })}
        />
      )}
      {stage && (
        <Choice
          label={t(part === 'uni' ? 'mark_uni' : 'mark_school')} hint={t('mark_hint')} value={mark} options={marks}
          onChange={(v) => say('grade', { [part]: { grade: Number(v), scale: '5' } })}
        />
      )}
    </div>
  );
}

function Citizenship({ p, say }: Asking) {
  const { lang } = useApp();
  const q = useT(answers);
  const f = useFmt();
  const { citizenship } = p.extra;
  const [abroad, setAbroad] = useState(false);
  const lands = useMemo(() => CITIZENSHIPS.filter((c) => c !== 'UZ').map((c) => ({ value: c, label: f.country(c) })).sort((a, b) => a.label.localeCompare(b.label, lang)), [f, lang]);
  const at = citizenship === 'UZ' ? 'UZ' : citizenship || abroad ? 'other' : '';
  return (
    <>
      <Choice
        label={q('q_citizenship')} value={at} options={[{ value: 'UZ', label: f.country('UZ') }, { value: 'other', label: q('other_country') }]}
        onChange={(v) => {
          setAbroad(v === 'other');
          say('citizenship', { extra: { citizenship: v === 'UZ' ? 'UZ' : '' } });
        }}
      />
      {at === 'other' && <Select label={q('which_country')} options={lands} value={citizenship} onChange={(c) => say('citizenship', { extra: { citizenship: c } })} />}
    </>
  );
}
