// Certificates are changed one at a time and with a button: half of one is worth nothing.
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { tashkentToday } from '../../shared/dates';
import { certEnds, certValid } from '../../shared/match';
import { CERTS_MAX } from '../../shared/limits';
import { scoreText, TESTS, type TestKey } from '../../shared/names';
import { emptyProfile, profileProblems, type Cert } from '../../shared/profile';
import { unlocks } from '../../shared/suggest';
import type { ProfileInfo } from '../../shared/types';
import { api } from '../api';
import { useFmt, useT } from '../context';
import { invalidate, put, useAction } from '../data';
import { errors } from '../i18n/errors';
import { problems } from '../i18n/fields';
import { home } from '../i18n/home';
import { profile } from '../i18n/profile';
import { useMatches } from '../matches';
import { Link } from '../router';
import { NumberField } from '../ui/fields';
import { confirm } from '../ui/float';
import { Btn, Choice, DateField, ErrorLine, Icon, Input, Row, Rows, Select, stopAtWrong, Tick } from '../ui/kit';
import { pathsOf, save, tell, useDraft, writing } from './draft';
import { FormSheet } from './sheet';

export function Certs() {
  const { p, student } = useDraft();
  const { list } = useMatches({}, p);
  const [open, setOpen] = useState<Cert | 'new' | null>(null);
  const t = useT(profile);
  const h = useT(home);
  const f = useFmt();
  const today = tashkentToday();
  const unlock = !student && list && unlocks(list)[0];
  const box = useRef<HTMLDivElement>(null);
  const was = useRef(open);
  useEffect(() => {
    // With a removed certificate its row is gone, and the focus with it.
    if (was.current && !open && document.activeElement === document.body) box.current?.querySelector('button')?.focus();
    was.current = open;
  }, [open]);
  const says = (c: Cert) => {
    if (!certValid(c, today)) return <span className="pf-warn"><Icon name="warning/fill" size={18} />{t('expired')}</span>;
    const end = certEnds(c);
    // The two years of TOPIK begin with the day of its results, some weeks after the exam.
    if (end) return t(c.test === 'topik' ? 'valid_about' : 'valid_until', { day: f.day(end) });
    return c.date ? t('taken_on', { day: f.day(c.date) }) : t('no_day');
  };
  return (
    <div ref={box} className="pf-whole stack g20">
      {p.certs.length > 0 && (
        <Rows label={t('cert')}>
          {p.certs.map((c, i) => <Row key={`${c.test} ${c.score} ${i}`} onClick={() => setOpen(c)} title={f.result(c.test, c.score)} sub={says(c)} />)}
        </Rows>
      )}
      {p.certs.length < CERTS_MAX
        ? <div className="cluster"><Btn kind={p.certs.length ? 'line' : 'soft'} icon="plus" onClick={() => setOpen('new')}>{t('add_cert')}</Btn></div>
        : <p className="muted">{t('certs_full', { n: CERTS_MAX })}</p>}
      {!p.certs.length && <Tick checked={p.no_certs} onChange={(no_certs) => tell({ no_certs })} hint={t('none_yet_hint')}>{t('none_yet')}</Tick>}
      {unlock && unlock.count > 1 && (
        <Link className="pf-unlock" to={`/universities?unlock=${unlock.test}`}>
          <Icon name="key" size={26} /><b>{h('unlock', { test: f.result(unlock.test, unlock.min), n: unlock.count })}</b><Icon name="caret-right" size={18} />
        </Link>
      )}
      {open && <CertSheet old={open === 'new' ? null : open} onClose={() => setOpen(null)} />}
    </div>
  );
}

const same = (a: Cert, b: Cert) => a.test === b.test && a.score === b.score && a.date === b.date && a.number === b.number;
/** Levels and grades are chosen, points are typed. */
const chosen = (test: TestKey) => TESTS[test].max <= 6;
const EMPTY = { test: '' as TestKey | '', score: null as number | null, date: '', number: '' };

function CertSheet({ old, onClose }: { old: Cert | null; onClose: () => void }) {
  const { from, to } = pathsOf(useDraft().student);
  const [c, setC] = useState(old ?? EMPTY);
  const [tried, setTried] = useState(false);
  const { busy, error, run } = useAction();
  const t = useT(profile);
  const f = useFmt();
  const e = useT(errors);
  const say = useT(problems);
  const dirty = JSON.stringify(c) !== JSON.stringify(old ?? EMPTY);
  useEffect(() => {
    writing(dirty && !busy);
    return () => writing(false);
  }, [dirty, busy]);
  const change = (some: Partial<typeof c>) => setC({ ...c, ...some });
  const whole = c.test !== '' && c.score !== null ? (c as Cert) : null;
  const wrong = whole ? profileProblems({ ...emptyProfile(), certs: [whole] }) : {};
  const scoreError = !tried ? undefined : c.score === null ? e('required') : wrong['certs.0.score'] && say(wrong['certs.0.score']);

  /** The list may have changed in another window: the change is made to the one that is there now. Nothing stands in it twice. */
  const keep = (edit: (list: Cert[]) => Cert[]) =>
    run(async () => {
      await save();
      const now = await api<ProfileInfo>('GET', from);
      const certs = edit(now.profile.certs).filter((x, i, all) => all.findIndex((y) => same(x, y)) === i);
      const info = await api<ProfileInfo>('PATCH', to, { certs });
      put<ProfileInfo>(from, (old) => ({ ...old, ...info }));
      invalidate('/applications');
      onClose();
    });
  const submit = (form: HTMLElement) => {
    flushSync(() => setTried(true));
    if (stopAtWrong(form) || !whole) return;
    void keep((list) => (old && list.some((x) => same(x, old)) ? list.map((x) => (same(x, old) ? whole : x)) : [...list, whole]));
  };
  const drop = async () => {
    if (await confirm({ title: t('drop_cert', { name: f.result(old!.test, old!.score) }), yes: t('remove'), danger: true })) void keep((list) => list.filter((x) => !same(x, old!)));
  };
  const close = async () => {
    if (!dirty || (await confirm({ title: t('unsaved'), text: t('unsaved_hint'), yes: t('leave'), no: t('stay'), danger: true }))) onClose();
  };

  const x = c.test ? TESTS[c.test] : null;
  return (
    <FormSheet
      title={old ? f.result(old.test, old.score) : t('add_cert')} yes={t('save')} busy={busy} onClose={() => void close()} onSend={submit}
      other={!!old && <Btn kind="danger" icon="trash" disabled={busy} onClick={() => void drop()}>{t('remove')}</Btn>}
    >
      <Select
        label={t('test')} options={(Object.keys(TESTS) as TestKey[]).map((value) => ({ value, label: f.test(value) }))} value={c.test}
        onChange={(test) => { setTried(false); change({ test: test as TestKey | '', score: null }); }} error={tried && !c.test && e('required')}
      />
      {x && c.test && (chosen(c.test) ? (
        <Choice
          label={t('level')} error={scoreError} value={c.score === null ? '' : String(c.score)} onChange={(v) => change({ score: Number(v) })}
          options={Array.from({ length: x.max - x.min + 1 }, (_, i) => ({ value: String(x.min + i), label: scoreText(c.test as TestKey, x.min + i) }))}
        />
      ) : (
        <NumberField label={t('score')} error={scoreError} hint={t(x.step === 1 ? 'range' : 'range_step', { min: x.min, max: x.max, step: x.step })} whole={x.step >= 1} value={c.score} onChange={(score) => change({ score })} />
      ))}
      {x && (
        <>
          <DateField
            optional label={t('test_day')} hint={x.years > 0 && t('valid_for', { n: x.years })} value={c.date} onChange={(date) => change({ date })}
            error={wrong['certs.0.date'] && say(wrong['certs.0.date'])}
          />
          <Input optional label={t('number')} autoComplete="off" spellCheck={false} value={c.number} onChange={(number) => change({ number })} />
        </>
      )}
      <ErrorLine error={error} />
    </FormSheet>
  );
}
