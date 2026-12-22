// What a visitor tells about themselves in place of a profile. It stays on this device.
import { useState } from 'react';
import { tashkentToday } from '../../shared/dates';
import { isUpper, scoreText, TESTS, type Level, type TestKey } from '../../shared/names';
import { certProblems, emptyProfile, SCALE_ORDER, SCALES, type Profile, type Scale, type Uni } from '../../shared/profile';
import { levelOf, tally } from '../../shared/suggest';
import { useFmt, useT, type Fmt } from '../context';
import { forgetGuest, tellGuest, useGuest, type Answers as Told } from '../guest';
import { problems } from '../i18n/fields';
import { places } from '../i18n/places';
import { useMatches } from '../matches';
import { NumberField } from '../ui/fields';
import { Sheet } from '../ui/float';
import { Btn, Choice, Select } from '../ui/kit';
import { levelsIn } from './wish';
import { whole } from './words';

/** What the wanted studies build on: school, or for a master's the university. */
const base = (p: Profile) => (isUpper(levelOf(p)) ? p.uni : p.school);
const nobody = emptyProfile();
const within = (n: number | null, { min, max }: { min: number; max: number }) => n !== null && n >= min && n <= max;

/** «Bakalavr, maktabni tugatgan, IELTS 6.5» – what the list below is counted for, in one line. */
export function toldBy(p: Profile, level: Level, t: ReturnType<typeof useT<typeof places>>, f: Fmt): string {
  const b = (isUpper(level) && p.uni) || p.school;
  const done = b?.finished ? t(b === p.uni ? 'told_uni' : 'told_school') : b?.end_year ? t('told_year', { year: b.end_year }) : '';
  const cert = p.certs[0] ? whole(f.result(p.certs[0].test, p.certs[0].score)) : p.no_certs ? t('told_no_cert') : '';
  return [f.level(level), done, b?.grade ? t('told_grade', { x: whole(`${f.num(b.grade, 2)} / ${f.num(SCALES[b.scale].max, 1)}`) }) : '', cert].filter(Boolean).join(', ');
}

/** `one`: asked on the page of a single university, where the list is of no interest. */
export function Answers({ one: single, onClose }: { one?: boolean; onClose: () => void }) {
  const t = useT(places);
  const p = useT(problems);
  const f = useFmt();
  const kept = useGuest();
  const told = kept ?? nobody;
  const { list, catalog } = useMatches({}, told);
  const level = levelOf(told);
  const from = base(told);
  const scale: Scale = from?.scale ?? '5';
  // What is typed wrong stays in its field and never reaches the answer below.
  const [grade, setGrade] = useState<number | null>(from?.grade ?? null);
  const [test, setTest] = useState<TestKey | 'none' | ''>(told.certs[0]?.test ?? (told.no_certs ? 'none' : ''));
  const [score, setScore] = useState<number | null>(told.certs[0]?.score ?? null);

  const tell = (a: Told) => tellGuest({ goals: { level }, ...a });
  const study = (some: Partial<Pick<Uni, 'finished' | 'end_year' | 'grade' | 'scale'>>) =>
    tell(isUpper(level) ? { uni: { degree: level === 'phd' ? 'master' : 'bachelor', ...some } } : { school: some });
  const setLevel = (l: Level) => {
    if (isUpper(l) !== isUpper(level)) setGrade(null);
    tellGuest({ goals: { level: l }, uni: isUpper(l) ? { degree: l === 'phd' ? 'master' : 'bachelor' } : null });
  };
  const setMark = (n: number | null, s: Scale) => {
    setGrade(n);
    study({ grade: within(n, SCALES[s]) ? n : null, scale: s });
  };
  const today = tashkentToday();
  const wrong = (key: typeof test, n: number | null) => (key && key !== 'none' && n !== null ? certProblems({ test: key, score: n, date: '' }, today).score : undefined);
  const setCert = (key: typeof test, n: number | null) => {
    setTest(key);
    setScore(n);
    tell({ certs: key && key !== 'none' && n !== null && !wrong(key, n) ? [{ test: key, score: n, date: '', number: '' }] : [], no_certs: key === 'none' });
  };
  const off = wrong(test, score);

  // School ends in June: after that the next one to finish does so a year later.
  const year = Number(today.slice(0, 4)) + (today.slice(5) > '06-30' ? 1 : 0);
  const asked = new Set(catalog?.universities.flatMap((u) => u.programs.flatMap((x) => x.tests.map((n) => n.test))));
  const tests = (Object.keys(TESTS) as TestKey[]).filter((k) => asked.has(k) || k === test);
  const one = test && test !== 'none' ? TESTS[test] : null;
  const few = one && (one.max - one.min) / one.step <= 20;
  const left = [from?.finished || from?.end_year, from?.grade !== null && from?.grade !== undefined, told.no_certs || told.certs.length].filter((x) => !x).length;
  const n = list && tally(list);
  const can = n ? n.safe + n.good + n.hard : 0;

  return (
    <Sheet
      title={t('guest_sheet')} onClose={onClose}
      foot={(
        <div className="pl-foot">
          <p aria-live="polite">{left ? t('guest_left', { n: left }) : single ? '' : can ? t('guest_can', { n: can }) : t('can_none')}</p>
          <Btn onClick={onClose}>{t(single ? 'guest_result' : 'guest_show')}</Btn>
        </div>
      )}
    >
      <div className="stack g24 pl-text">
        <Choice label={t('q_level')} options={levelsIn(catalog).map((l) => ({ value: l, label: f.level(l) }))} value={level} onChange={setLevel} />
        <Choice
          label={t(level === 'phd' ? 'q_master' : isUpper(level) ? 'q_bachelor' : 'q_school')}
          options={[{ value: 'yes', label: t('finished') }, ...[year, year + 1].map((y) => ({ value: String(y), label: t('finish_in', { year: y }) }))]}
          value={from?.finished ? 'yes' : from?.end_year ? String(from.end_year) : ''}
          onChange={(v) => study(v === 'yes' ? { finished: true, end_year: null } : { finished: false, end_year: Number(v) })}
        />
        <div className="cols">
          <NumberField label={t('q_grade')} value={grade} onChange={(g) => setMark(g, scale)} error={grade !== null && !within(grade, SCALES[scale]) && p('grade')} />
          <Select label={t('q_scale')} empty={false} options={SCALE_ORDER.map((value) => ({ value, label: f.name(SCALES[value].names) }))} value={scale} onChange={(s) => setMark(grade, s as Scale)} />
        </div>
        <div className="cols">
          <Select label={t('q_cert')} options={[{ value: 'none', label: t('no_cert') }, ...tests.map((k) => ({ value: k, label: f.test(k) }))]} value={test} onChange={(v) => setCert(v as typeof test, null)} />
          {one && test && test !== 'none' && (few
            ? <Select label={t('q_score')} options={Array.from({ length: (one.max - one.min) / one.step + 1 }, (_, i) => one.min + i * one.step).map((x) => ({ value: String(x), label: scoreText(test, x) }))} value={score === null ? '' : String(score)} onChange={(v) => setCert(test, v ? Number(v) : null)} />
            : <NumberField label={t('q_score')} value={score} onChange={(x) => setCert(test, x)} hint={`${one.min} – ${one.max}`} error={off && p(off)} />)}
        </div>
        <p className="small muted">{t('guest_kept')}</p>
        {kept && <Btn kind="quiet" size="s" icon="trash" className="pl-forget" onClick={() => { forgetGuest(); onClose(); }}>{t('guest_forget')}</Btn>}
      </div>
    </Sheet>
  );
}
