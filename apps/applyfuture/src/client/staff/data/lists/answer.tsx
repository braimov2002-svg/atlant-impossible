// The answer to a wish: students can see the institution by now, or why we do not add it.
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { tashkentToday } from '../../../../shared/dates';
import { LANGS, type Lang } from '../../../../shared/names';
import { findUniversities } from '../../../../shared/search';
import type { DataCountry, DataPlace, UniRequest } from '../../../../shared/types';
import { api, ApiError } from '../../../api';
import { useApp } from '../../../context';
import { invalidate, put, useAction } from '../../../data';
import { data } from '../../../i18n/data';
import { line } from '../../../places/words';
import { Link, pageOf, useRoute } from '../../../router';
import { Sheet, toast, useUnsaved } from '../../../ui/float';
import { Btn, Choice, ErrorLine, Icon, Row, Rows, SearchBox, stopAtWrong, TextArea, Tick } from '../../../ui/kit';
import { Tile } from '../../../ui/tile';
import { useWords } from '../facts';
import { deskOf } from '../institution/way';
import { useLand } from './country';
import { askers, requestsAt, type Wish } from './wishes';

const WHY_NOT = ['dl_say_soon', 'dl_say_not_listed', 'dl_say_no_foreign', 'dl_say_not_found'] as const;
type Ready = (typeof WHY_NOT)[number] | 'dl_say_there';
const NAMES: Record<Lang, string> = { uz: 'O‘zbekcha', ru: 'Русский', en: 'English' };

/** The language most of them read the app in; if no language has more of them, `mine`: that of the one who answers. */
function langOf(requests: UniRequest[], mine: Lang): Lang {
  const n = (l: Lang) => askers(requests.filter((r) => r.student!.lang === l));
  return [...LANGS].sort((a, b) => n(b) - n(a) || Number(b === mine) - Number(a === mine))[0];
}
const Wrong = ({ children }: { children: string }) => <p className="field-error"><Icon name="warning-circle/fill" size={18} />{children}</p>;

/** `places`: what is entered, of which students see the active ones. `land`: the country they asked for, if we have it. */
export function Answer({ wish, places, land, onClose }: { wish: Wish; places: DataPlace[]; land: DataCountry | undefined; onClose: () => void }) {
  const { t } = useWords();
  const called = useLand();
  const { lang: mine } = useApp();
  const act = useAction();
  const [first] = wish.requests;
  const page = pageOf(useRoute().query);
  /** As they were when this was opened: what is there now may be a colleague's answer. */
  const [asked] = useState(wish.requests);
  const seen = places.filter((p) => p.active);
  const found = seen.find((p) => p.id === (first.university?.id ?? wish.here?.id));

  const [what, setWhat] = useState<'done' | 'declined' | ''>(first.status === 'open' ? '' : first.status);
  const [picked, setPicked] = useState<number | null | undefined>();
  const [words, setWords] = useState(wish.name);
  /** The sentence that was pressed, and what was made of it by hand. */
  const [ready, setReady] = useState<Ready | null>(null);
  const [typed, setTyped] = useState<string | null>(first.status === 'open' ? null : first.answer);
  /** null: a ready sentence goes to each student in their own language. */
  const [lang, setLang] = useState<Lang | null>(null);
  const [to, setTo] = useState(() => wish.requests.map((r) => r.id));
  const [tried, setTried] = useState(false);
  const form = useRef<HTMLDivElement>(null);

  // As long as nothing is chosen, what is known speaks: students see it by now, or they do not.
  const kind = what || (found ? 'done' : '');
  const place = picked === null ? undefined : picked ? seen.find((p) => p.id === picked) : found;
  const name = (kind === 'done' && place?.name) || wish.name;
  const shown = lang ?? langOf(wish.requests, mine);
  /** In the language of the student, not in that of the one who answers. */
  const sentence = (key: Ready, l = shown) => line([data[key][LANGS.indexOf(l)].replaceAll('{name}', name)]);
  const key = ready ?? (kind === 'done' && place ? 'dl_say_there' : null);
  const text = typed ?? (key ? sentence(key) : '');
  const textFor = (r: UniRequest) => (typed === null && key && !lang ? sentence(key, r.student!.lang) : text.trim());
  const chosen = asked.filter((r) => to.includes(r.id));
  const mixed = chosen.some((r) => textFor(r) !== text.trim());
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
    form.current!.querySelector<HTMLElement>('.dl-which :is(input, .btn)')?.focus();
  };
  const turn = (k: 'done' | 'declined') => {
    setReady(null);
    setWhat(k);
  };

  const hits = words.trim() ? findUniversities(words, seen).slice(0, 6) : [];
  const send = async () => {
    flushSync(() => setTried(true));
    if (stopAtWrong(form.current!) || !kind) return;
    /** Who got it, whom a colleague has answered meanwhile, and who has taken the request back. */
    const [done, late, gone]: number[][] = [[], [], []];
    const sent = await act.run(async () => {
      for (const r of chosen) {
        try {
          await api('POST', `/staff/requests/${r.id}`, { status: kind, answer: textFor(r), was: r.answer, university_id: kind === 'done' ? place!.id : undefined });
          done.push(r.id);
        } catch (e) {
          if (!(e instanceof ApiError) || !['changed', 'not_found'].includes(e.code)) throw e;
          (e.code === 'changed' ? late : gone).push(r.id);
        }
      }
      return true;
    });
    put<{ requests: UniRequest[]; more: boolean }>(requestsAt(page), (old) => old && { ...old, requests: old.requests.map((r) => (done.includes(r.id) ? { ...r, status: kind, answer: textFor(r), answered_at: tashkentToday() } : r)) });
    // Also when it broke off: some may have their answer already.
    invalidate('/staff/requests', '/staff');
    if (!sent) return;
    if (done.length) toast(t('dl_a_sent'), { tone: 'ok' });
    if (late.length) toast(t('dl_a_late', { n: late.length }), { tone: 'warn' });
    if (gone.length) toast(t('dl_a_gone', { n: gone.length }), { tone: 'warn' });
    onClose();
  };
  const many = asked.length > 1;
  // That it opens later is no answer about a country that is open.
  const reasons = WHY_NOT.filter((k) => k !== 'dl_say_soon' || land?.state !== 'open');
  return (
    <Sheet
      title={t('dl_a_title', { name: wish.name })} onClose={() => void close()}
      foot={<><Btn kind="line" onClick={() => void close()}>{t('cancel')}</Btn><Btn icon="paper-plane-tilt" busy={act.busy} onClick={send}>{many ? t('dl_a_send_n', { n: askers(chosen) }) : t('dl_a_send')}</Btn></>}
    >
      <div ref={form} className="stack g24">
        {!many && <div><b>{first.student!.name}</b>{first.note && <p className="dl-note">{first.note}</p>}</div>}
        <Choice
          label={t('dl_a_what')} error={tried && !kind && t('dl_a_x_what')} value={kind} onChange={turn}
          options={[{ value: 'done', label: t('dl_a_done') }, { value: 'declined', label: t('dl_a_declined') }]}
        />
        {kind === 'done' && (
          <fieldset className="field dl-which">
            <legend className="field-label">{t('dl_a_which')}</legend>
            {place ? (
              <div className="dl-picked">
                <Tile word={place.slug} size={44} />
                <span className="row-main"><b>{place.name}</b><span className="row-sub">{line([place.city, called(place.country)])}</span></span>
                <Btn kind="quiet" size="s" onClick={() => pick(null)}>{t('dl_a_other')}</Btn>
              </div>
            ) : (
              <>
                <form onSubmit={(e) => { e.preventDefault(); form.current!.querySelector<HTMLElement>('.dl-which .row')?.focus(); }}><SearchBox label={t('dl_a_which')} value={words} onChange={setWords} /></form>
                {tried && <Wrong>{t('dl_a_x_which')}</Wrong>}
                {hits.length > 0 && <Rows label={t('dl_a_which')}>{hits.map((p) => <Row key={p.id} onClick={() => { setWords(''); pick(p.id); }} lead={<Tile word={p.slug} size={44} />} title={p.name} sub={line([p.city, called(p.country)])} />)}</Rows>}
                {words.trim() && !hits.length && <p role="status">{t('dl_a_no_hit')}</p>}
                <p className="muted">{wish.here && !wish.here.active ? <>{t('dl_a_unseen', { name: wish.here.name })} <Link className="link" to={deskOf(wish.here.id)}>{t('dl_w_open')}</Link></> : t('dl_a_first')}</p>
              </>
            )}
          </fieldset>
        )}
        {kind && (kind === 'declined' || place) && (
          <div className="stack g12">
            <TextArea label={t('dl_a_text')} hint={t(mixed ? 'dl_a_text_own' : 'dl_a_text_hint')} error={tried && !text.trim() && t('dl_a_x_text')} rows={5} maxLength={1000} lang={shown} value={text} onChange={setTyped} />
            <div className="dl-ready">
              <Choice label={t(kind === 'done' ? 'dl_a_lang' : 'dl_a_ready')} value={shown} onChange={setLang} options={LANGS.map((l) => ({ value: l, label: NAMES[l] }))} />
              {kind === 'declined' && <ul>{reasons.map((k) => <li key={k}><button type="button" lang={shown} aria-pressed={typed === null && k === key} onClick={() => use(k)}>{sentence(k)}</button></li>)}</ul>}
            </div>
          </div>
        )}
        {many && (
          <fieldset className="field dl-to">
            <legend className="field-label">{t('dl_a_who')}</legend>
            {asked.map((r) => <Tick key={r.id} checked={to.includes(r.id)} onChange={(on) => setTo(on ? [...to, r.id] : to.filter((x) => x !== r.id))} hint={r.note}>{r.student!.name}</Tick>)}
            {tried && !to.length && <Wrong>{t('dl_a_x_who')}</Wrong>}
          </fieldset>
        )}
        <ErrorLine error={act.error} />
      </div>
    </Sheet>
  );
}
