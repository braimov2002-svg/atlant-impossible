// Letters of the university: who sent them, what they seem to say, and what follows from them.
import { useRef, useState } from 'react';
import { noticeText } from '../../../shared/notify';
import { canMove } from '../../../shared/status';
import type { AppDetail, Letter, StudentDetail } from '../../../shared/types';
import { api } from '../../api';
import { useFmt, useT } from '../../context';
import { invalidate, useAction } from '../../data';
import { upload } from '../../files';
import { desk } from '../../i18n/desk';
import { Sheet, toast } from '../../ui/float';
import { Banner, Btn, ErrorLine, Icon, IconBtn, Input, Row, Rows, Section, Select, Tag, TextArea } from '../../ui/kit';
import { FileView } from '../../ui/viewer';
import type { Open } from './case';
import type { Step } from './choose';
import { Told, useForm } from './form';
import { isOurs, isTheirs } from './words';

export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};
/** A page of theirs, called by its host. */
export const Site = ({ url }: { url: string }) => <a className="link dk-tap" href={url} target="_blank" rel="noreferrer">{hostOf(url)}</a>;

/** The part of a domain that has one owner: oia.cau.ac.kr → cau.ac.kr. */
const owner = (host: string) => {
  const parts = host.toLowerCase().split('.');
  return parts.slice(parts.at(-1)!.length === 2 && /^(ac|co|com|edu|go|gob|gov|ne|net|or|org|re)$/.test(parts.at(-2) ?? '') ? -3 : -2).join('.');
};
/** A mail that did not come from the domain of the university's site. */
export function strange(a: AppDetail, l: Letter) {
  const from = l.source === 'mail' && /@([^\s@>]+)>?$/.exec(l.from)?.[1];
  return !!from && owner(from) !== owner(hostOf(a.website));
}

/** What it says still has to be entered. Where the university answers the student, they do that themselves. */
const isNew = (a: AppDetail, l: Letter) => !l.handled && !isTheirs(a);

/** Anybody can write in the name of a university: its address stands next to the official one. */
export function Sender({ a, letter }: { a: AppDetail; letter: Letter }) {
  const t = useT(desk);
  return (
    <dl className="dk-sender">
      <div><dt>{t('from')}</dt><dd>{letter.from}</dd></div>
      <div><dt>{t('site')}</dt><dd><Site url={a.website} /></dd></div>
    </dl>
  );
}

export function LettersPart({ a, open }: { a: AppDetail; open: (o: Open) => void }) {
  const t = useT(desk);
  const f = useFmt();
  if (a.status === 'draft') return null;
  return (
    <Section title={t('letters')} action={<Btn kind="quiet" size="s" icon="plus" onClick={() => open({ do: 'add_letter' })}>{t('letter_add')}</Btn>}>
      {a.letters.length > 0 ? (
        <Rows>
          {[...a.letters].reverse().map((l) => (
            <Row
              key={l.id} onClick={() => open({ do: 'letter', id: l.id })} lead={<Icon name={l.handled ? 'envelope-open' : 'envelope-simple'} size={26} />} title={l.subject || t('no_subject')}
              sub={<>{l.from}, {f.moment(l.created_at)}{isNew(a, l) && l.suggested && <><br />{t('seems', { status: f.status(l.suggested) })}</>}</>}
              end={isNew(a, l) && <Tag tone="warn">{t('letter_new')}</Tag>}
            />
          ))}
        </Rows>
      ) : <p className="muted">{t(a.inbox ? 'letters_none_box' : 'letters_none', { email: a.inbox ?? '' })}</p>}
    </Section>
  );
}

export function LetterSheet({ a, who, letter: l, open, onClose }: { a: AppDetail; who: StudentDetail | undefined; letter: Letter; open: (o: Open) => void; onClose: () => void }) {
  const t = useT(desk);
  const f = useFmt();
  const { busy, error, run } = useAction();
  const [other, setOther] = useState('');
  const others = who?.apps.filter((x) => x.id !== a.id && x.status !== 'draft') ?? [];
  const handled = (application_id?: number) => run(async () => {
    await api('POST', `/letters/${l.id}/handled`, application_id ? { application_id } : {});
    invalidate();
    toast(t(application_id ? 'letter_moved' : 'letter_done'));
    onClose();
  });
  const step = (to: Step | null) => open(to ? { do: 'step', to, letter: l } : { do: 'answer', letter: l });
  const odd = strange(a, l);
  const says = l.suggested && l.suggested !== 'draft' && canMove(a.status, l.suggested) ? l.suggested : null;
  return (
    <Sheet
      wide title={l.subject || t('no_subject')} onClose={onClose}
      foot={!l.handled && (isTheirs(a) ? <Btn kind="line" busy={busy} onClick={() => void handled()}>{t('letter_handled')}</Btn> : (
        <>
          <div className="dk-two">
            <Btn kind="quiet" busy={busy} onClick={() => void handled()}>{t('letter_handled')}</Btn>
            {says && <Btn kind="soft" onClick={() => step(null)}>{t('letter_other')}</Btn>}
          </div>
          <Btn kind={odd ? 'line' : 'main'} onClick={() => step(says)}>{t(says ? `t_${says}` : 'letter_what')}</Btn>
        </>
      ))}
    >
      <div className="stack g20">
        <Sender a={a} letter={l} />
        {odd ? <Banner tone="bad" title={t('strange')}>{t('strange_text')}</Banner> : l.source === 'mail' && !l.handled && <Banner tone="warn" title={t('compare')}>{t('compare_text')}</Banner>}
        {l.source === 'staff' && <p className="small muted">{t('letter_by_us', { day: f.moment(l.created_at) })}</p>}
        {isNew(a, l) && l.suggested && <p className="muted">{t('seems_text', { status: f.status(l.suggested) })}</p>}
        {l.body ? <p className="letter-body">{l.body}</p> : <p className="muted">{t('letter_no_text')}</p>}
        {l.files.map((x) => <FileView key={x.id} url={`/letters/${l.id}/files/${x.id}`} name={x.name} mime={x.mime} size={x.size} />)}
        {others.length > 0 && (
          <form className="dk-inline" onSubmit={(e) => { e.preventDefault(); if (other) void handled(Number(other)); }}>
            <Select label={t('letter_not_here')} value={other} onChange={setOther} options={others.map((x) => ({ value: String(x.id), label: `${x.university.name}, ${f.term(x.term)}` }))} />
            <Btn kind="line" type="submit" disabled={!other} busy={busy}>{t('letter_move')}</Btn>
          </form>
        )}
        <ErrorLine error={error} />
      </div>
    </Sheet>
  );
}

const MAX_FILES = 5;
/** What came another way: by phone, on paper, to our own address. */
export function AddLetter({ a, who, open, onClose }: { a: AppDetail; who: StudentDetail | undefined; open: (o: Open) => void; onClose: () => void }) {
  const t = useT(desk);
  const f = useFmt();
  const { busy, error, run } = useAction();
  const [form, setForm] = useState({ from: '', subject: '', body: '' });
  const [files, setFiles] = useState<File[]>([]);
  const [cut, setCut] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const add = (more: File[]) => {
    setFiles([...files, ...more].slice(0, MAX_FILES));
    setCut(files.length + more.length > MAX_FILES);
  };
  const { id, early, stops, close } = useForm(!!(form.subject || form.body || files.length), onClose);
  const subject = form.subject.trim();
  const empty = !form.body.trim() && !files.length;
  const save = () => {
    if (stops()) return;
    void run(async (tried) => {
      await upload(`/applications/${a.id}/letters`, { subject, body: form.body.trim() || undefined, from: form.from.trim() || undefined, file: files, tried });
      invalidate();
      toast(t('step_done'), isOurs(a) || isTheirs(a) ? {} : { action: { label: t('letter_what'), run: () => open({ do: 'answer' }) } });
      onClose();
    });
  };
  const lang = who?.lang ?? 'uz';
  return (
    <Sheet title={t('letter_add_title')} onClose={() => void close()} foot={<><Btn kind="line" onClick={() => void close()}>{t('cancel')}</Btn><Btn type="submit" form={id} busy={busy}>{t('step_yes')}</Btn></>}>
      <form id={id} className="stack g20" noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        <p>{t('letter_add_text')}</p>
        <Input label={t('letter_subject')} value={form.subject} onChange={(v) => setForm({ ...form, subject: v })} maxLength={300} error={early && !subject && t('need_subject')} />
        <Input label={t('from')} optional value={form.from} onChange={(v) => setForm({ ...form, from: v })} maxLength={200} placeholder={a.university.name} />
        <TextArea label={t('letter_body')} value={form.body} onChange={(v) => setForm({ ...form, body: v })} rows={6} error={early && empty && t('need_body')} />
        <div className="stack g8">
          <input ref={pick} type="file" hidden multiple accept=".pdf,image/jpeg,image/png,image/webp" onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ''; }} />
          {files.map((x, i) => <span key={i} className="dk-file"><Icon name="paperclip" size={18} /><span>{x.name} <small className="muted">{f.size(x.size)}</small></span><IconBtn icon="x" label={t('file_drop', { name: x.name })} onClick={() => setFiles(files.filter((_, n) => n !== i))} /></span>)}
          {files.length < MAX_FILES && <div><Btn kind="soft" size="s" icon="paperclip" onClick={() => pick.current!.click()}>{t('file_add')}</Btn></div>}
          {cut && <p className="field-error" role="alert"><Icon name="warning-circle/fill" size={18} />{t('files_cut', { n: MAX_FILES })}</p>}
          <p className="field-hint">{t('files_hint')}</p>
        </div>
        <Told lang={lang} {...noticeText('letter', { uni: a.university.name, subject }, lang)} />
        <ErrorLine error={error} />
      </form>
    </Sheet>
  );
}
