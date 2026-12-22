// The answer to a wish for a university: added, or why not.
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { LANGS, type Lang } from '../../../shared/names';
import { tashkentToday } from '../../../shared/dates';
import { findUniversities } from '../../../shared/search';
import type { UniRequest } from '../../../shared/types';
import { api, ApiError, qs } from '../../api';
import { useFmt, useMe, useT } from '../../context';
import { invalidate, put, useAction } from '../../data';
import { unis } from '../../i18n/universities';
import { useCatalog } from '../../matches';
import { line } from '../../places/words';
import { pageOf, useRoute } from '../../router';
import { Sheet, toast, useUnsaved } from '../../ui/float';
import { Btn, Choice, ErrorLine, Row, Rows, SearchBox, stopAtWrong, TextArea, Tick } from '../../ui/kit';
import { Tile } from '../../ui/tile';
import { Wrong } from './fields';
import { useUniversities } from './list';
import { askers, keyOf, type Wish } from './wishes';

/** The open ones first, then the newest answers. */
export const requestsAt = (page: number) => `/staff/requests?status=all${page > 1 ? `&page=${page}` : ''}`;
export const newPath = ({ name, requests: [r] }: Wish) => `/staff/catalog/new${qs({ name, country: r.country || undefined, request: r.status === 'open' ? r.id : undefined })}`;

const READY = { done: ['say_added', 'say_was'], declined: ['say_no_foreign', 'say_no_closed', 'say_no_country', 'say_no_find'] } as const;
type Ready = (typeof READY)['done' | 'declined'][number];

/** A request does not say the language of the student: only what was typed shows it. Uzbek is typed in Cyrillic too. */
const inRussian = (text: string) => /[а-яё]/i.test(text) && !/[ўқғҳ]/i.test(text);

/** `university`: the one just added for this wish. */
export function Answer({ wish, university, onClose }: { wish: Wish; university?: number; onClose: () => void }) {
  const t = useT(unis);
  const f = useFmt();
  const me = useMe();
  const act = useAction();
  const catalog = useCatalog().data?.universities ?? [];
  const hidden = useUniversities(me.role === 'admin').data?.universities.find((u) => !u.active && wish.requests.some((r) => keyOf(r.name) === keyOf(u.name)));
  const [first] = wish.requests;
  const page = pageOf(useRoute().query);
  /** As they were when this was opened: what is there now may be a colleague's answer. */
  const [asked] = useState(wish.requests);
  const given = university ?? first.university?.id;
  const found = (given ? catalog.find((u) => u.id === given) : undefined) ?? wish.here;

  const [what, setWhat] = useState<'done' | 'declined' | ''>(first.status === 'open' ? '' : first.status);
  const [picked, setPicked] = useState<number | null | undefined>();
  const [words, setWords] = useState(wish.name);
  /** The sentence that was pressed, and what was made of it by hand. */
  const [ready, setReady] = useState<Ready | null>(null);
  const [typed, setTyped] = useState<string | null>(first.status === 'open' ? null : first.answer);
  const [lang, setLang] = useState<Lang>(() => (wish.requests.filter((r) => inRussian(r.note + r.name)).length * 2 > wish.requests.length ? 'ru' : 'uz'));
  const [to, setTo] = useState(() => wish.requests.map((r) => r.id));
  const [tried, setTried] = useState(false);
  const form = useRef<HTMLDivElement>(null);

  // As long as nothing is chosen, what is known speaks: it is on the list by now, or it is not.
  const kind = what || (found ? 'done' : '');
  const uni = picked === null ? undefined : picked ? catalog.find((u) => u.id === picked) : found;
  const name = (kind === 'done' && uni?.name) || wish.name;
  /** In the language of the student, not in that of the one who answers. */
  const sentence = (key: Ready) => line([unis[key][LANGS.indexOf(lang)].replaceAll('{name}', name)]);
  const key = ready ?? (kind === 'done' && uni ? (university ? 'say_added' : 'say_was') : null);
  const text = typed ?? (key ? sentence(key) : '');
  /** Written by hand and not sent: a press beside the sheet must not throw it away. */
  const unsent = !!typed?.trim() && typed !== first.answer;
  const free = useUnsaved(unsent);
  const close = async () => {
    if (!act.busy && (await free())) onClose();
  };
  const use = (k: Ready) => {
    // What was written by hand is not lost.
    if (typed?.trim()) return setTyped(`${typed.trim()} ${sentence(k)}`);
    setTyped(null);
    setReady(k);
  };
  /** What was pressed is gone then: the cursor goes to what stands in its place. */
  const pick = (id: number | null) => {
    flushSync(() => setPicked(id));
    form.current!.querySelector<HTMLElement>('.un-which :is(input, .btn)')?.focus();
  };
  const turn = (k: 'done' | 'declined') => {
    setReady(null);
    setWhat(k);
  };

  const hits = words.trim() ? findUniversities(words, catalog).slice(0, 6) : [];
  const send = async () => {
    flushSync(() => setTried(true));
    if (stopAtWrong(form.current!) || !kind) return;
    const answer = text.trim();
    /** Who got it, whom a colleague has answered meanwhile, and who has taken the request back. */
    const [done, late, gone]: number[][] = [[], [], []];
    const sent = await act.run(async () => {
      for (const id of to) {
        try {
          await api('POST', `/staff/requests/${id}`, { status: kind, answer, was: asked.find((r) => r.id === id)!.answer, university_id: kind === 'done' ? uni!.id : undefined });
          done.push(id);
        } catch (e) {
          if (!(e instanceof ApiError) || !['changed', 'not_found'].includes(e.code)) throw e;
          (e.code === 'changed' ? late : gone).push(id);
        }
      }
      return true;
    });
    put<{ requests: UniRequest[]; more: boolean }>(requestsAt(page), (old) => old && { ...old, requests: old.requests.map((r) => (done.includes(r.id) ? { ...r, status: kind, answer, answered_at: tashkentToday() } : r)) });
    // Also when it broke off: some may have their answer already.
    invalidate('/staff/requests', '/staff');
    if (!sent) return;
    if (done.length) toast(t('a_sent'));
    if (late.length) toast(t('a_late', { n: late.length }), { tone: 'warn' });
    if (gone.length) toast(t('a_part', { n: gone.length }), { tone: 'warn' });
    onClose();
  };
  const many = wish.requests.length > 1;
  return (
    <Sheet title={t('a_title', { name: wish.name })} onClose={() => void close()} foot={<><Btn kind="line" onClick={() => void close()}>{t('cancel')}</Btn><Btn icon="paper-plane-tilt" busy={act.busy} onClick={send}>{many ? t('a_send_n', { n: askers(wish.requests.filter((r) => to.includes(r.id))) }) : t('a_send')}</Btn></>}>
      <div ref={form} className="stack g24">
        {!many && <div><b>{first.student?.name}</b>{first.note && <p className="un-note">{first.note}</p>}</div>}
        <Choice
          label={t('a_what')} error={tried && !kind && t('e_a_what')} value={kind} onChange={turn}
          options={[{ value: 'done', label: t('a_done') }, { value: 'declined', label: t('a_declined') }]}
        />
        {kind === 'done' && (
          <fieldset className="field un-which">
            <legend className="field-label">{t('a_which')}</legend>
            {uni ? (
              <div className="un-picked">
                <Tile word={uni.slug} size={44} />
                <span className="row-main"><b>{uni.name}</b><span className="row-sub">{uni.city}, {f.country(uni.country)}</span></span>
                <Btn kind="quiet" size="s" onClick={() => pick(null)}>{t('a_other')}</Btn>
              </div>
            ) : (
              <>
                <form onSubmit={(e) => { e.preventDefault(); form.current!.querySelector<HTMLElement>('.un-which .row')?.focus(); }}><SearchBox label={t('a_which')} value={words} onChange={setWords} /></form>
                {tried && <Wrong>{t('e_a_which')}</Wrong>}
                {hits.length > 0 && <Rows label={t('a_which')}>{hits.map((u) => <Row key={u.id} onClick={() => { setWords(''); pick(u.id); }} lead={<Tile word={u.slug} size={44} />} title={u.name} sub={`${u.city}, ${f.country(u.country)}`} />)}</Rows>}
                {words.trim() && !hits.length && <p role="status">{t('a_no_hit')}</p>}
                {me.role !== 'admin' ? <p className="muted">{t('a_staff')}</p>
                  : hidden ? <div className="stack g8"><p>{t('a_is_hidden', { name: hidden.name })}</p><Btn kind="line" size="s" className="un-self" to={`/staff/catalog/${hidden.id}`}>{t('open')}</Btn></div>
                    : <Btn kind="line" size="s" icon="plus" className="un-self" to={newPath(wish)}>{t('a_add')}</Btn>}
              </>
            )}
          </fieldset>
        )}
        {kind && (kind === 'declined' || uni) && (
          <div className="stack g12">
            <TextArea label={t('a_text')} hint={t('a_text_hint')} error={tried && !text.trim() && t('e_a_text')} rows={5} maxLength={1000} lang={lang} value={text} onChange={setTyped} />
            <div className="un-ready">
              <p className="field-label">{t('a_ready')}</p>
              <Choice hideLabel label={t('a_lang')} value={lang} onChange={setLang} options={[{ value: 'uz', label: "O‘zbekcha" }, { value: 'ru', label: 'Русский' }, { value: 'en', label: 'English' }]} />
              <ul>{READY[kind].map((k) => <li key={k}><button type="button" lang={lang} aria-pressed={typed === null && k === key} onClick={() => use(k)}>{sentence(k)}</button></li>)}</ul>
            </div>
          </div>
        )}
        {many && (
          <fieldset className="field un-to">
            <legend className="field-label">{t('a_who')}</legend>
            {wish.requests.map((r) => <Tick key={r.id} checked={to.includes(r.id)} onChange={(on) => setTo(on ? [...to, r.id] : to.filter((x) => x !== r.id))} hint={r.note}>{r.student?.name}</Tick>)}
            {tried && !to.length && <Wrong>{t('e_a_who')}</Wrong>}
          </fieldset>
        )}
        <div className="un-failed"><ErrorLine error={act.error} /></div>
      </div>
    </Sheet>
  );
}
