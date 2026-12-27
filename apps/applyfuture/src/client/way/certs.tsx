// The certificates of somebody who tells about them for the first time: which exam, the score and the day, all in place.
import { useState } from 'react';
import { tashkentToday } from '../../shared/dates';
import { TESTS, type TestKey } from '../../shared/names';
import { certProblems, type Cert, type Profile, type Question } from '../../shared/profile';
import { certEnds, certValid } from '../../shared/rounds';
import { useFmt, useT } from '../context';
import type { Answers } from '../guest';
import { answers } from '../i18n/answers';
import { problems } from '../i18n/fields';
import { landing } from '../i18n/landing';
import { NumberField } from '../ui/fields';
import { Choice, DateField, Select } from '../ui/kit';

/** What people have most often; any other exam comes through «another one». */
const COMMON: TestKey[] = ['ielts', 'toefl', 'topik'];
/** Few enough scores to choose from; points are typed. */
const few = (test: TestKey) => (TESTS[test].max - TESTS[test].min) / TESTS[test].step < 20;

export function Certificates({ p, say, begin: first }: { p: Profile; /** Keeps the answer; it takes the place of «I don't know». */ say: (q: Question, a: Answers) => void; /** The exam in question: its score is asked at once. */ begin?: TestKey }) {
  const t = useT(landing);
  const q = useT(answers);
  const f = useFmt();
  /** Chosen, with the day but no score yet: the answers keep a certificate only once it has one. */
  const [begun, setBegun] = useState<Partial<Record<TestKey, string>>>(first && !p.certs.some((c) => c.test === first) ? { [first]: '' } : {});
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
