// What this application is about, how to follow it at the university, and what came from there.
import { useId, useState, type ReactNode } from 'react';
import type { AppDetail } from '../../shared/types';
import { api } from '../api';
import { useFmt, useT } from '../context';
import { invalidate, useAction } from '../data';
import { applications } from '../i18n/applications';
import { Link } from '../router';
import { confirm, Sheet, toast, useUnsaved } from '../ui/float';
import { Letters } from '../ui/history';
import { Btn, Choice, CopyBtn, ErrorLine, Facts, IconBtn, Input, Section, TextArea } from '../ui/kit';
import { wasSent } from './when';

const canEdit = (a: AppDetail) => a.status === 'draft' || a.status === 'fix';

export function About({ a }: { a: AppDetail }) {
  const t = useT(applications);
  const f = useFmt();
  const [editing, setEditing] = useState(false);
  const { fee, tuition: price } = a.full_program;
  const day = (d: string | null) => (d ? t(a.close_sure ? 'until' : 'until_about', { day: f.day(d) }) : t('unknown'));
  const waits = canEdit(a) && !wasSent(a) && !a.shut;
  return (
    <Section title={t('about')} action={canEdit(a) && a.shut !== 'gone' && <Btn kind="quiet" size="s" icon="pencil-simple" onClick={() => setEditing(true)}>{t('edit')}</Btn>}>
      <Facts items={[
        [t('f_program'), f.text(a.program.name)],
        [t('f_major'), a.major],
        [t('f_start'), f.term(a.term)],
        [t('f_send'), waits && day(a.send_by)],
        [t('f_close'), waits && day(a.close_on)],
        // Where there is little room the line may end after the dash.
        [t('f_tuition'), !price ? t('unknown') : price.max ? <>{f.range(price.min, price.max, price.currency).replace('–\u00a0', '– ')} <span className="nowrap">{t(`per_${price.per}`)}</span></> : t('free')],
        [t('f_fee'), !fee ? t('unknown') : fee.amount ? f.money(fee.amount, fee.currency) : t('no_fee')],
        [t('f_note'), a.student_note && <span className="ap-note">{a.student_note}</span>],
      ]} />
      <p className="ap-links">
        <Link className="link" to={`/u/${a.university.slug}`}>{t('sources')}</Link>
        {a.website && <a className="link" href={a.website} target="_blank" rel="noreferrer">{t('website')}</a>}
      </p>
      {editing && <Edit a={a} onClose={() => setEditing(false)} />}
    </Section>
  );
}

/** The start, the major and a word to our staff: open until our staff have it. */
function Edit({ a, onClose }: { a: AppDetail; onClose: () => void }) {
  const t = useT(applications);
  const f = useFmt();
  const id = useId();
  const { busy, error, run } = useAction();
  const [term, setTerm] = useState(a.term);
  const [major, setMajor] = useState(a.major);
  const [note, setNote] = useState(a.student_note);
  const dirty = term !== a.term || major !== a.major || note !== a.student_note;
  useUnsaved(dirty);
  const close = async () => {
    if (!dirty || (await confirm({ title: t('unsaved'), text: t('unsaved_hint'), yes: t('leave'), no: t('stay'), danger: true }))) onClose();
  };
  const save = () => run(async () => {
    if (dirty) {
      await api('PATCH', `/applications/${a.id}`, { major, student_note: note, ...(term === a.term ? {} : { term }) });
      invalidate();
      toast(t('saved'));
    }
    onClose();
  });
  const starts = [{ term: a.term, close: a.close_on, sure: a.close_sure }, ...a.intakes].sort((x, y) => x.term.localeCompare(y.term));
  const majors = a.full_program.majors ?? [];
  return (
    <Sheet title={t('edit_title')} onClose={() => void close()} foot={<><Btn kind="line" onClick={() => void close()}>{t('cancel')}</Btn><Btn type="submit" form={id} busy={busy}>{t('save')}</Btn></>}>
      <form id={id} className="stack g20" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {starts.length > 1 && (
          <Choice
            label={t('edit_start')} value={term} onChange={setTerm}
            options={starts.map((i) => ({ value: i.term, label: <>{f.term(i.term)}{i.close && <small className="ap-start">{t(i.sure ? 'until' : 'until_about', { day: f.day(i.close) })}</small>}</> }))}
          />
        )}
        <Input label={t('f_major')} hint={t('edit_major_hint')} optional value={major} onChange={setMajor} maxLength={120} list={majors.length ? `${id}-majors` : undefined} />
        {majors.length > 0 && <datalist id={`${id}-majors`}>{majors.map((m) => <option key={m} value={m} />)}</datalist>}
        <TextArea label={t('f_note')} hint={t('edit_note_hint')} optional value={note} onChange={setNote} maxLength={1000} rows={4} />
        <ErrorLine error={error} />
      </form>
    </Sheet>
  );
}

/** What is copied more often than read. A long address is best broken after its @. */
function Copied({ text, label, className, children }: { text: string; label?: string; className?: string; children?: ReactNode }) {
  const at = text.indexOf('@') + 1;
  return <span className="ap-copy"><span className={className}>{text.slice(0, at)}{at > 0 && <wbr />}{text.slice(at)}</span><CopyBtn text={text} label={label} />{children}</span>;
}

/** The account at the university's site. The password is asked of the server only when somebody wants to see it. */
export function Portal({ a }: { a: AppDetail }) {
  const t = useT(applications);
  const { busy, error, run } = useAction();
  const [password, setPassword] = useState('');
  const { url, login, has_password } = a.portal ?? { url: '', login: '', has_password: false };
  if (!url && !login && !has_password) return null;
  const show = () => run(async () => setPassword((await api<{ password: string }>('GET', `/applications/${a.id}/portal`)).password));
  return (
    <Section title={t('portal')}>
      <div className="stack g12">
        <Facts items={[
          [t('login'), login && <Copied text={login} label={`${t('login')}: ${t('copy')}`} />],
          [t('password'), has_password && (password
            ? <Copied className="ap-secret" text={password} label={`${t('password')}: ${t('copy')}`}><IconBtn icon="eye-slash" label={t('hide')} onClick={() => setPassword('')} /></Copied>
            : <Btn kind="soft" size="s" icon="eye" busy={busy} aria-label={`${t('password')}: ${t('show')}`} onClick={() => void show()}>{t('show')}</Btn>)],
        ]} />
        <ErrorLine error={error} />
        <p className="muted">{t('portal_text')}</p>
        {url && <div><Btn kind="line" icon="globe-simple" href={url}>{t('portal_open')}</Btn></div>}
      </div>
    </Section>
  );
}

/** Where the originals are. */
export function Post({ a }: { a: AppDetail }) {
  const t = useT(applications);
  if (!a.post) return null;
  const { courier, tracking } = a.post;
  return (
    <Section title={t('post')}>
      <Facts items={[[t('courier'), courier], [t('tracking'), tracking && <Copied className="tab-num" text={tracking} label={`${t('tracking')}: ${t('copy')}`} />]]} />
    </Section>
  );
}

/** What the university wrote, and the address it writes to. */
export function Mail({ a }: { a: AppDetail }) {
  const t = useT(applications);
  const inbox = a.turn !== 'nobody' && !canEdit(a) && a.inbox;
  if (!a.letters.length && !inbox) return null;
  return (
    <Section title={t('letters')}>
      {a.letters.length > 0 && <Letters letters={a.letters} />}
      {inbox && <p className="muted">{t('inbox')}: <b><Copied text={inbox} /></b></p>}
    </Section>
  );
}
