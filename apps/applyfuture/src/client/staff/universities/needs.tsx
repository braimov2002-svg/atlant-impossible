// Who may apply: the mark, the certificate, the school.
import { useEffect, useState } from 'react';
import type { Program, TestNeed } from '../../../shared/catalog';
import { isUpper, TESTS, type TestKey } from '../../../shared/names';
import { SCALES, type Scale } from '../../../shared/profile';
import { useFmt, useT } from '../../context';
import { unis } from '../../i18n/universities';
import { NumberField } from '../../ui/fields';
import { Icon, IconBtn, Select, Tick } from '../../ui/kit';
import { useDraft, useProgram } from './draft';
import { AddBy, At, Num, One, Words, Wrong } from './fields';

/** 4.3 is used by some Korean universities but by no student of ours: only its percent is kept. */
type Named = Scale | '4.3' | 'other';
const ORDER: Named[] = ['5', '4', '4.3', '4.5', '10', '100', 'other'];
const ends = (s: Named) => (s === '4.3' ? { min: 0, max: 4.3 } : SCALES[s === 'other' ? '100' : s]);
const round = (n: number, parts: number) => Math.round(n * 10 ** parts) / 10 ** parts;
/** Not kept within 0–100: a mark the scale does not have must be seen as a mistake. */
const percent = (mark: number, s: Named) => round(((mark - ends(s).min) / (ends(s).max - ends(s).min)) * 100, 1);

/** The mark is typed as the university writes it; what we compare is the percent. */
function Grade({ i }: { i: number }) {
  const t = useT(unis);
  const f = useFmt();
  const { p, put, at } = useProgram(i);
  const { hold } = useDraft();
  const pct = p.min_grade ?? null;
  const [scale, setScale] = useState<Named | ''>(p.min_scale ?? (pct === null ? '' : 'other'));
  const [mark, setMark] = useState(() => (pct === null || !scale ? null : round(ends(scale).min + (pct / 100) * (ends(scale).max - ends(scale).min), 2)));
  // What was typed here before it was closed is gone.
  useEffect(() => hold(`${at}.min_grade`, null), []);
  const change = (m: number | null, s: Named | '') => {
    setMark(m);
    setScale(s);
    hold(`${at}.min_grade`, m !== null && !s ? 'e_scale' : null);
    put({ min_grade: m === null || !s ? null : percent(m, s), min_scale: s === '' || s === '4.3' || s === 'other' ? undefined : s });
  };
  const good = pct !== null && pct >= 0 && pct <= 100;
  return (
    <div className="stack g8">
      <div className="un-grade">
        <At path={`${at}.min_grade`}>{(error) => <NumberField label={t('l_grade')} hint={t('h_grade')} error={error} value={mark} onChange={(m) => change(m, scale)} />}</At>
        <Select
          label={t('l_scale')} value={scale} onChange={(s) => change(mark, s as Named | '')}
          options={ORDER.map((s) => ({ value: s, label: s === 'other' ? t('scale_other') : s === '4.3' ? 'GPA 4.3' : f.name(SCALES[s].names) }))}
        />
      </div>
      {good && scale !== '' && (
        <p className="un-says" role="status">
          <Icon name="percent" size={18} />
          <span>
            {t('grade_is', { p: f.num(pct, 1), m: f.num(1 + pct / 25, 1) })}
            {pct < 40 && <b> {t('grade_low')}</b>}
            {scale === '4.3' && <> {t('grade_43')}</>}
          </span>
        </p>
      )}
    </div>
  );
}

const LETTERS = Array.from({ length: 6 }, (_, k) => k + 1);
function Test({ i, j }: { i: number; j: number }) {
  const t = useT(unis);
  const f = useFmt();
  const { p, put, at } = useProgram(i);
  const { cut } = useDraft();
  const x = p.tests[j];
  const T = TESTS[x.test];
  const change = (min: number | null) => put({ tests: p.tests.map((y, k) => (k === j ? { ...y, min: min as number } : y)) });
  const steps = x.test.startsWith('cefr_') || x.test === 'topik' ? LETTERS : x.test === 'testdaf' ? [3, 4, 5] : null;
  const name = f.test(x.test);
  const props = { label: `${name}: ${t('l_score').toLowerCase()}` };
  return (
    <li className="un-test">
      <At path={`${at}.tests[${j}].min`}>
        {(error) =>
          steps ? (
            <Select {...props} error={error} value={x.min === null ? '' : String(x.min)} onChange={(v) => change(v ? Number(v) : null)} options={steps.map((n) => ({ value: String(n), label: f.result(x.test, n) }))} />
          ) : <NumberField {...props} error={error} hint={t('h_score', { min: f.num(T.min), max: f.num(T.max) })} value={x.min} onChange={change} />}
      </At>
      <IconBtn icon="trash" size={20} label={t('drop_test', { name })} onClick={() => { cut(`${at}.tests`); put({ tests: p.tests.filter((_, k) => k !== j) }); }} />
    </li>
  );
}

export function Needs({ i }: { i: number }) {
  const t = useT(unis);
  const f = useFmt();
  const { p, put, at } = useProgram(i);
  const rule = p.school_rule ?? '';
  // Rules about the school certificate are for those who come from school.
  const young = !isUpper(p.level) && p.level !== 'language';
  const free = (Object.keys(TESTS) as TestKey[]).filter((k) => !p.tests.some((x) => x.test === k));
  return (
    <div className="stack g32">
      <Grade i={i} />
      <div className="stack g20">
        <At path={`${at}.tests`}>
          {(error) => (
            <div className="stack g12">
              <div><h4 className="h3">{t('l_tests')}</h4><p className="field-hint">{t('h_tests')}</p></div>
              {error && <Wrong>{error}</Wrong>}
              {p.tests.length > 0 && <ul className="un-tests">{p.tests.map((x, j) => <Test key={x.test} i={i} j={j} />)}</ul>}
              <AddBy label={t('l_test')} button={t('add_test')} options={free.map((k) => ({ value: k, label: f.test(k) }))} onAdd={(k) => put({ tests: [...p.tests, { test: k, min: null } as unknown as TestNeed] })} />
            </div>
          )}
        </At>
        <One
          path={`${at}.tests_required`} label={t('l_must')} hint={p.tests_required === false ? t('h_must_no') : undefined}
          value={p.tests_required === null ? 'none' : p.tests_required ? 'yes' : 'no'} onChange={(v) => put({ tests_required: v === 'none' ? null : v === 'yes' })}
          options={[{ value: 'yes', label: t('must_yes') }, { value: 'no', label: t('must_no') }, { value: 'none', label: t('must_none') }]}
        />
        {(p.tests.length > 0 || p.tests_to_start) && <Tick checked={!!p.tests_to_start} onChange={(tests_to_start) => put({ tests_to_start })} hint={t('h_to_start')}>{t('l_to_start')}</Tick>}
        <Words path={`${at}.tests_note`} label={t('l_tests_note')} optional value={p.tests_note} onChange={(tests_note) => put({ tests_note })} />
      </div>
      {(young || rule || p.school_years) && (
        <div className="stack g20">
          <One
            path={`${at}.school_rule`} label={t('l_rule')} hint={t(`h_rule_${rule || 'none'}`)} value={rule} onChange={(v) => put({ school_rule: (v || undefined) as Program['school_rule'] })}
            options={(['', 'lyceum', 'foundation'] as const).map((v) => ({ value: v, label: t(`rule_${v || 'none'}`) }))}
          />
          <div className="cols"><Num path={`${at}.school_years`} whole optional label={t('l_years')} hint={t('h_years')} unit={t('u_years')} value={p.school_years} onChange={(school_years) => put({ school_years })} /></div>
        </div>
      )}
      <Tick checked={!!p.contest} onChange={(on) => put({ contest: on || undefined })} hint={t('h_contest')}>{t('l_contest')}</Tick>
    </div>
  );
}
