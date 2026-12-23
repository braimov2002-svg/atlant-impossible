// One conversation: a student and our staff.
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { tashkentToday } from '../../shared/dates';
import type { Message, Person } from '../../shared/types';
import { api, qs } from '../api';
import { useApp, useErrorText, useFmt, useT } from '../context';
import { put, secondsSince, useAction, useGet, useKept } from '../data';
import { dict } from '../i18n';
import { Link } from '../router';
import { toast } from './float';
import { Btn, ErrorLine, Icon, IconBtn, Show } from './kit';

const texts = dict({
  write: ['Xabar yozing', 'Напишите сообщение', 'Write a message'],
  list: ['Yozishma', 'Переписка', 'The conversation'],
  you: ['Siz', 'Вы', 'You'],
  read: ["o'qildi", 'прочитано', 'read'],
  sending: ['yuborilmoqda', 'отправляем', 'sending'],
  not_sent: ['Yuborilmadi.', 'Не отправлено.', 'Not sent.'],
  not_gone: ['Xabaringiz yuborilmadi. Qayta oching, matni saqlanib turibdi.', 'Сообщение не отправлено. Откройте его снова: текст сохранён.', 'Your message was not sent. Open it again: the text is still there.'],
  about_app: ['Ariza haqida', 'О заявке', 'About the application'],
  too_long: ['Xabar juda uzun: {n} belgi ortiqcha.', 'Слишком длинное сообщение: лишних символов {n}.', 'The message is too long by {n} {n:character|characters}.'],
});
interface Talk { student: Person; messages: Message[] }
/** `at`: when it was first sent. `after`: the newest message known then. */
interface Waiting { key: number; body: string; at: number; after: number; error: unknown }
const LONGEST = 4000;
/** As many as the server gives at once: a shorter answer is the last one. */
const PAGE = 200;
/** The day it was written, in Tashkent. */
const dayOf = (m: Message) => tashkentToday(new Date(`${m.created_at.replace(' ', 'T')}Z`));
/** The server tidies the gaps between the words. */
const oneLine = (s: string) => s.trim().replace(/\s+/g, ' ');
let last = 0;

/** Addresses in a message can be pressed; everything else stays plain text. */
const withLinks = (body: string): ReactNode[] =>
  body.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])/g).map((part, i) => (i % 2 ? <a key={i} href={part} target="_blank" rel="noreferrer noopener">{part}</a> : part));

/**
 * `student`: for staff, whose conversation it is. `application`: messages written here are
 * about this application. `empty`: what stands here before the first message.
 */
export function Chat({ student, application, empty }: { student?: number; application?: number; empty?: ReactNode }) {
  const t = useT(texts);
  const f = useFmt();
  const errorText = useErrorText();
  const { user } = useApp();
  const staff = user!.role !== 'student';
  const path = `/messages${qs({ student })}`;
  const q = useGet<Talk>(path);
  // What was written and has not gone waits for its author, a question about an application at that application. In
  // memory only: a passport number has no place on the device.
  const place = `${path} ${application ?? ''}`;
  const [text, setText] = useKept(`text ${place}`, '');
  const [waiting, setWaiting] = useKept<Waiting[]>(`waiting ${place}`, []);
  const box = useRef<HTMLDivElement>(null);
  const list = q.data?.messages;
  const newest = list?.at(-1)?.id ?? 0;
  /** Everything shown when older ones were asked for, and those. */
  const [past, setPast] = useState<{ list: Message[]; end: boolean }>({ list: [], end: false });
  const messages = [...new Map([...past.list, ...(list ?? [])].map((m) => [m.id, m])).values()].sort((a, b) => a.id - b.id);
  const older = useAction();
  const more = () =>
    older.run(async () => {
      const { messages: rest } = await api<Talk>('GET', `/messages${qs({ student, before: messages[0].id })}`);
      const el = box.current!;
      const below = el.scrollHeight - el.scrollTop;
      flushSync(() => setPast({ list: [...rest, ...messages], end: rest.length < PAGE }));
      // What was being read stays where it was.
      el.scrollTop = el.scrollHeight - below;
    });

  // While somebody looks at it, a conversation is asked more often than the rest of the app.
  const known = useRef(0);
  known.current = newest;
  useEffect(() => {
    const ask = async () => {
      if (document.hidden) return;
      try {
        const more = await api<Talk>('GET', `/messages${qs({ student, after: known.current || undefined })}`);
        if (more.messages.length) put<Talk>(path, (old) => (old ? { ...old, messages: [...old.messages, ...more.messages.filter((m) => !old.messages.some((o) => o.id === m.id))] } : old));
      } catch {
        // The next try will tell.
      }
    };
    const timer = setInterval(() => void ask(), 7000);
    return () => clearInterval(timer);
  }, [path, student]);
  // Stays at the newest message unless somebody has scrolled up to read.
  const near = useRef(true);
  useLayoutEffect(() => {
    const el = box.current;
    if (el && near.current) el.scrollTop = el.scrollHeight;
  }, [newest, waiting.length]);

  const send = async (body: string, again?: Waiting) => {
    near.current = true;
    const { key, at, after } = again ?? { key: ++last, at: Date.now(), after: list ? newest : Infinity };
    setWaiting((w) => [...w.filter((x) => x.key !== key), { key, body, at, after, error: null }]);
    try {
      await api('POST', '/messages', { body, student_id: student, application_id: application, tried: again && secondsSince(at) });
      await q.reload();
      setWaiting((w) => w.filter((x) => x.key !== key));
    } catch (error) {
      setWaiting((w) => w.map((x) => (x.key === key ? { ...x, error } : x)));
      // The author has gone on, sure that it was sent.
      if (!box.current) toast(t('not_gone'), { tone: 'bad' });
    }
  };
  // It had arrived all the same, and only the answer was lost.
  const there = (w: Waiting) => !!w.error && !!list?.some((m) => m.id > w.after && m.staff === staff && oneLine(m.body) === oneLine(w.body));
  useEffect(() => {
    if (waiting.some(there)) setWaiting((w) => w.filter((x) => !there(x)));
  }, [newest, waiting]);
  // Only what comes from now on is read aloud, not everything that was there.
  const [aloud, setAloud] = useState(false);
  useEffect(() => {
    setAloud(false);
    if (!list) return;
    const timer = setTimeout(setAloud, 500, true);
    return () => clearTimeout(timer);
  }, [!list, past]);

  const id = useId();
  const over = text.trim().length - LONGEST;
  const submit = () => {
    const body = text.trim();
    if (!body || over > 0) return;
    setText('');
    void send(body);
  };

  return (
    <div className="chat">
      <div className="chat-list" ref={box} tabIndex={0} role="log" aria-live={aloud && !older.busy ? 'polite' : 'off'} aria-label={t('list')} onScroll={(e) => { const el = e.currentTarget; near.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        <Show q={q}>
          {() => (
            <>
              {!messages.length && !waiting.length && empty}
              {!past.end && messages.length >= PAGE && <p className="chat-day"><Btn kind="line" size="s" busy={older.busy} onClick={() => void more()}>{t('show_more')}</Btn></p>}
              <ErrorLine error={older.error} />
              {messages.map((m, i) => {
                const on = dayOf(m);
                const head = i && on === dayOf(messages[i - 1]) ? null : <p className="chat-day">{f.day(on)}</p>;
                const mine = m.staff === staff;
                return (
                  <Fragment key={m.id}>
                    {head}
                    <div className={`chat-msg ${mine ? 'mine' : ''}`}>
                      <b className={mine ? 'sr' : 'chat-who'}>{mine ? t('you') : m.author}</b>
                      <p>{withLinks(m.body)}</p>
                      <small>
                        {m.application_id && m.application_id !== application && <Link to={staff ? `/staff/queue/${m.application_id}` : `/apps/${m.application_id}`}>{t('about_app')}</Link>}
                        <time>{f.moment(m.created_at).split(', ').at(-1)}</time>
                        {mine && m.read && <Icon name="checks" size={16} />}
                        {mine && m.read && <span className="sr">{t('read')}</span>}
                      </small>
                    </div>
                  </Fragment>
                );
              })}
            </>
          )}
        </Show>
        {waiting.map((w) => (
          <div key={w.key} aria-live="off" className={`chat-msg mine ${w.error ? 'failed' : 'going'}`}>
            <b className="sr">{t('you')}</b>
            <p>{w.body}</p>
            {w.error ? <small role="alert">{t('not_sent')} {errorText(w.error)} <button type="button" className="link" onClick={() => void send(w.body, w)}>{t('retry')}</button></small> : <small>{t('sending')}</small>}
          </div>
        ))}
      </div>
      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <textarea
          className="input" rows={1} data-first aria-invalid={over > 0} aria-describedby={over > 0 ? id : undefined} aria-label={t('write')} placeholder={t('write')} value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // On a computer Enter sends and Shift+Enter begins a new line; a phone's Enter is only a new line.
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || window.matchMedia('(pointer: coarse)').matches) return;
            e.preventDefault();
            submit();
          }}
        />
        <IconBtn icon="paper-plane-tilt/fill" label={t('send')} aria-disabled={!text.trim() || over > 0} onClick={submit} className="chat-send" />
      </form>
      {over > 0 && <p className="field-error" id={id}>{t('too_long', { n: over })}</p>}
    </div>
  );
}
