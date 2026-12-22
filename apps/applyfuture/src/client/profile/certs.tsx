// Certificates are changed one at a time and with a button: half of one is worth nothing.
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { tashkentToday } from '../../shared/dates';
import { CERTS_MAX } from '../../shared/limits';
import { SECTIONS, TESTS, type Section, type TestKey } from '../../shared/names';
import { certProblems, type Cert } from '../../shared/profile';
import { certEnds, certValid } from '../../shared/rounds';
import type { ProfileInfo } from '../../shared/types';
import { instead } from '../answers/steps';
import { api } from '../api';
import { useFmt, useT } from '../context';
import { useAction } from '../data';
import { errors } from '../i18n/errors';
import { problems } from '../i18n/fields';
import { profile } from '../i18n/profile';
import { NumberField } from '../ui/fields';
import { confirm, useUnsaved } from '../ui/float';
import { Btn, Choice, DateField, ErrorLine, Fold, Icon, Input, Row, Rows, Select, stopAtWrong, Tick } from '../ui/kit';
import { save, tell, tellNow, useDraft } from './draft';
import { FormSheet } from './sheet';

const PARTS = Object.keys(SECTIONS) as Section[];
/** `section`: the best score of one part, where the report has them. */
const exam = (k: TestKey): { min: number; max: number; step: number; years: number; section?: number } => TESTS[k];
const lacksParts = (c: Cert) => !!exam(c.test).section && PARTS.some((k) => c.sections?.[k] === undefined);

/** `parts`: how many programmes have a minimum for each part of an exam. */
export function Certs({ parts, brief }: { parts?: ReadonlyMap<TestKey, number>; /** Only what decides something: without the number of the certificate. */ brief?: boolean }) {
  const { p } = useDraft();
  const [open, setOpen] = useState<Cert | 'new' | null>(null);
  const t = useT(profile);
  const f = useFmt();
  const today = tashkentToday();
  const box = useRef<HTMLDivElement>(null);
  const was = useRef(open);
  useEffect(() => {
    // With a removed certificate its row is gone, and the focus with it.
    if (was.current && !open && document.activeElement === document.body) box.current?.querySelector('button')?.focus();
    was.current = open;
  }, [open]);
  const says = (c: Cert) => {
    if (!certValid(c, today)) return <span className="pf-warn"><Icon name="warning/fill" size={18} />{t('expired')}</span>;
    // What some programmes want to know before they can say anything.
    if (!c.date && TESTS[c.test].years) return <span className="pf-warn"><Icon name="question" size={18} />{t('tell_day')}</span>;
    const n = lacksParts(c) ? parts?.get(c.test) : 0;
    if (n) return <span className="pf-warn"><Icon name="question" size={18} />{t('tell_parts', { n })}</span>;
    const end = certEnds(c);
    // The two years of TOPIK begin with the day of its results, some weeks after the exam.
    if (end) return t(c.test === 'topik' ? 'valid_about' : 'valid_until', { day: f.day(end) });
    return c.date ? t('taken_on', { day: f.day(c.date) }) : t('no_end');
  };
  return (
    <div ref={box} className="stack g12">
      {p.certs.length > 0 && (
        <Rows label={t('cert')}>
          {p.certs.map((c, i) => <Row key={`${c.test} ${c.score} ${i}`} onClick={() => setOpen(c)} title={f.result(c.test, c.score)} sub={says(c)} />)}
        </Rows>
      )}
      {p.certs.length < CERTS_MAX
        ? <div className="cluster"><Btn kind={p.certs.length ? 'line' : 'soft'} icon="plus" onClick={() => setOpen('new')}>{t('add_cert')}</Btn></div>
        : <p className="muted">{t('certs_full', { n: CERTS_MAX })}</p>}
      {!p.certs.length && <Tick checked={p.no_certs} onChange={(no_certs) => tell(instead(p, 'certs', { no_certs }))} hint={t('none_yet_hint')}>{t('none_yet')}</Tick>}
      {open && <CertSheet old={open === 'new' ? null : open} parts={parts} brief={brief} onClose={() => setOpen(null)} />}
    </div>
  );
}

const same = (a: Cert, b: Cert) => a.test === b.test && a.score === b.score && a.date === b.date && a.number === b.number;
/** Levels and grades are chosen, points are typed. */
const chosen = (test: TestKey) => TESTS[test].max <= 6 && TESTS[test].step === 1;
type Typed = Omit<Cert, 'test' | 'score'> & { test: TestKey | ''; score: number | null };
const EMPTY: Typed = { test: '', score: null, date: '', number: '' };

function CertSheet({ old, parts, brief, onClose }: { old: Cert | null; parts?: ReadonlyMap<TestKey, number>; brief?: boolean; onClose: () => void }) {
  const { p, student, guest } = useDraft();
  const [c, setC] = useState<Typed>(old ?? EMPTY);
  const [tried, setTried] = useState(false);
  const { busy, error, run } = useAction();
  const t = useT(profile);
  const f = useFmt();
  const e = useT(errors);
  const say = useT(problems);
  const today = tashkentToday();
  const dirty = JSON.stringify(c) !== JSON.stringify(old ?? EMPTY);
  const free = useUnsaved(dirty);
  const change = (some: Partial<Typed>) => setC({ ...c, ...some });
  const x = c.test ? exam(c.test) : null;
  const whole = c.test !== '' && c.score !== null ? (c as Cert) : null;
  const wrong = whole ? certProblems(whole, today) : {};
  const scoreError = !tried ? undefined : c.score === null ? e('required') : wrong.score && say(wrong.score);
  const badPart = (n: number | undefined) => n !== undefined && !!x?.section && (n < 0 || n > x.section || Math.abs(n / x.step - Math.round(n / x.step)) > 1e-6);

  /** The list may have changed in another window: the change is made to the one that is there now. Nothing stands in it twice. */
  const keep = (edit: (list: Cert[]) => Cert[]) =>
    run(async () => {
      if (!guest) await save();
      const now = guest ? p : (await api<ProfileInfo>('GET', student ? `/staff/students/${student}` : '/profile')).profile;
      const certs = edit(now.certs).filter((a, i, all) => all.findIndex((b) => same(a, b)) === i);
      await tellNow(instead(now, 'certs', { certs }));
      onClose();
    });
  const submit = (form: HTMLElement) => {
    flushSync(() => setTried(true));
    if (stopAtWrong(form) || !whole) return;
    void keep((list) => (old && list.some((a) => same(a, old)) ? list.map((a) => (same(a, old) ? whole : a)) : [...list, whole]));
  };
  const drop = async () => {
    if (await confirm({ title: t('drop_cert', { name: f.result(old!.test, old!.score) }), yes: t('remove'), danger: true })) void keep((list) => list.filter((a) => !same(a, old!)));
  };
  const close = async () => {
    if (await free()) onClose();
  };

  // As soon as the day stands there, it is said what it means.
  const ends = whole && !wrong.date ? certEnds(whole) : null;
  const holds = !x ? '' : !x.years ? t('no_end') : !ends ? t('valid_for', { n: x.years }) : certValid(whole!, today) ? t(c.test === 'topik' ? 'valid_about' : 'valid_until', { day: f.day(ends) }) : t('ended_on', { day: f.day(ends) });
  const n = c.test ? parts?.get(c.test) : 0;
  return (
    <FormSheet
      title={old ? f.result(old.test, old.score) : t('add_cert')} yes={t('save')} busy={busy} onClose={() => void close()} onSend={submit}
      other={!!old && <Btn kind="danger" icon="trash" disabled={busy} onClick={() => void drop()}>{t('remove')}</Btn>}
    >
      <Select
        label={t('test')} options={(Object.keys(TESTS) as TestKey[]).map((value) => ({ value, label: f.test(value) }))} value={c.test}
        onChange={(test) => { setTried(false); change({ test: test as TestKey | '', score: null, sections: undefined }); }} error={tried && !c.test && e('required')}
      />
      {x && c.test && (chosen(c.test) ? (
        <Choice
          label={t('level')} error={scoreError} value={c.score === null ? '' : String(c.score)} onChange={(v) => change({ score: Number(v) })}
          options={Array.from({ length: x.max - x.min + 1 }, (_, i) => ({ value: String(x.min + i), label: f.score(c.test as TestKey, x.min + i) }))}
        />
      ) : (
        <NumberField label={t('score')} error={scoreError} hint={t(x.step === 1 ? 'range' : 'range_step', { min: f.num(x.min), max: f.num(x.max), step: f.num(x.step, 1) })} value={c.score} onChange={(score) => change({ score })} />
      ))}
      {x && (
        <DateField
          optional={!x.years} label={t('test_day')} hint={holds} value={c.date} onChange={(date) => change({ date })}
          error={wrong.date && say(wrong.date)}
        />
      )}
      {x?.section && (
        // Taken apart by exam: what was typed for one says nothing about another.
        <Fold key={c.test} title={t('parts')} open={!!n || !!c.sections}>
          <div className="stack g12">
            <p className="field-hint">{n ? t('parts_n', { n }) : t('parts_hint')}</p>
            <div className="cols">
              {PARTS.map((k) => (
                <NumberField
                  key={k} label={f.upper(f.section(k))} value={c.sections?.[k] ?? null} error={tried && badPart(c.sections?.[k]) && t('part_wrong', { max: f.num(x.section!) })}
                  onChange={(v) => { const { [k]: _, ...rest } = c.sections ?? {}; const next = v === null ? rest : { ...rest, [k]: v }; change({ sections: Object.keys(next).length ? next : undefined }); }}
                />
              ))}
            </div>
          </div>
        </Fold>
      )}
      {x && !brief && <Input optional label={t('number')} autoComplete="off" spellCheck={false} value={c.number} onChange={(number) => change({ number })} />}
      <ErrorLine error={error} />
    </FormSheet>
  );
}
