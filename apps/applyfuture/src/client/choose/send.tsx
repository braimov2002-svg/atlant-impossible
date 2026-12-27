// Everything that is ready goes with one press: what goes where stands there before it, what became of each after it. Those
// that are not ready are never sent; they stand below with what they lack. Each goes by the same route as from its own page.
import { useEffect, useRef, useState } from 'react';
import { blockers } from '../../shared/checklist';
import { isMine, sendingOf, wentIn } from '../../shared/choose';
import type { AppDetail, AppRow } from '../../shared/types';
import { api, ApiError, unsure } from '../api';
import { fillIn } from '../applications/fields';
import { groupsOf, useItemName } from '../applications/papers';
import { isOwn, useWords, whereOf } from '../applications/words';
import { useApp, useErrorText, useFmt, useT } from '../context';
import { invalidate, keepAsking, useMany } from '../data';
import { choose } from '../i18n/choose';
import { common } from '../i18n/common';
import { fields, type FieldPath } from '../i18n/fields';
import { useProfile } from '../matches';
import { isBroken } from '../papers/plan';
import { go, Link } from '../router';
import { small } from '../say';
import { sectionOf } from '../sections';
import { Sheet } from '../ui/float';
import { Btn, ErrorLine, Facts, Fold, Icon, Skeleton, Spinner } from '../ui/kit';
import { Tile } from '../ui/tile';
import '../css/applications.css';
import '../css/choose.css';

const pathOf = (a: { id: number }) => `/applications/${a.id}`;
const NONE: AppRow[] = [];

/**
 * How many could go now. Only those whose papers are all here are asked about in full: of the others the list says already
 * that they are not ready.
 */
export function useReady(apps: AppRow[] = NONE): AppDetail[] {
  const full = useMany<AppDetail>(apps.filter((a) => isMine(a) && !a.shut && a.docs.done === a.docs.total).map(pathOf));
  return sendingOf(full.data.flatMap((d) => d ?? [])).ready;
}

/** What the press means, for these: never more than is so. */
const howOf = (list: AppDetail[]) => ({ own: list.some(isOwn), us: list.some((a) => !isOwn(a)) });

/** To whom they go, in one sentence. */
export function useReadyText(ready: AppDetail[]) {
  const t = useT(choose);
  const { own, us } = howOf(ready);
  return t(us && !own ? 'ready_panel_us' : 'ready_panel');
}

/** The way in: how many are ready, and what sending means. `beside`: something else is more urgent on this page. */
export function SendReady({ ready, beside, onOpen }: { ready: AppDetail[]; beside?: boolean; onOpen: () => void }) {
  const t = useT(choose);
  const text = useReadyText(ready);
  if (!ready.length) return null;
  return (
    <section className={`panel ch-ready ${beside ? '' : 'brand'}`}>
      <h2 className={beside ? 'h2' : 'answer'}>{t('ready_big', { n: ready.length })}</h2>
      <p className={beside ? 'muted' : 'lead'}>{text}</p>
      <Btn size={beside ? 'm' : 'l'} icon="paper-plane-tilt" onClick={onOpen}>{t('send_open')}</Btn>
    </section>
  );
}

/** `unsure`: no answer came, and nobody can be asked now whether it arrived. */
type Out = 'wait' | 'busy' | 'done' | 'blocked' | 'unsure' | { error: unknown };
const isBad = (x?: Out) => x === 'blocked' || typeof x === 'object';

export function SendAll({ apps, onClose }: { apps: AppRow[]; onClose: () => void }) {
  const t = useT(choose);
  const c = useT(common);
  const { online } = useApp();
  const full = useMany<AppDetail>(apps.filter(isMine).map(pathOf));
  const person = useProfile().data?.profile.person;
  const words = useWords();
  /** What stood there when it was pressed: the list must not melt away under the outcome. */
  const [sent, setSent] = useState<AppDetail[] | null>(null);
  const [out, setOut] = useState<ReadonlyMap<number, Out>>(new Map());
  const [busy, setBusy] = useState(false);
  const known = full.data.flatMap((d) => d ?? []);
  const wrong = full.errors.find((e, i) => e && !full.data[i]);
  const loading = !sent && known.length < full.data.length;
  const now = sendingOf(known);
  const ready = sent ?? now.ready;
  const waiting = now.waiting.filter((a) => !ready.some((r) => r.id === a.id));
  const left = ready.filter((a) => { const x = out.get(a.id); return !x || typeof x === 'object'; });
  const done = ready.filter((a) => out.get(a.id) === 'done').length;
  const { own, us } = howOf(ready);
  const lost = ready.filter((a) => out.get(a.id) === 'unsure').map((a) => a.id);
  const tell = (id: number, x: Out) => setOut((old) => new Map(old).set(id, x));
  const rows = useRef<HTMLUListElement>(null);

  // Those nobody knows of yet are looked at again by themselves, until the server answers.
  const open = lost.join();
  useEffect(() => {
    if (!open || busy) return;
    const look = async () => {
      let some = false;
      for (const id of open.split(',').map(Number)) {
        await api<AppDetail>('GET', pathOf({ id })).then((a) => { some = true; tell(id, wentIn(a) ? 'done' : { error: new ApiError('network', 0) }); }, () => {});
      }
      if (some) await invalidate();
    };
    return keepAsking(look);
  }, [open, busy]);

  const send = async () => {
    const list = left;
    setSent(ready);
    setBusy(true);
    list.forEach((a) => tell(a.id, 'wait'));
    for (const a of list) {
      tell(a.id, 'busy');
      try {
        await api('POST', `${pathOf(a)}/submit`, { term: a.term });
        tell(a.id, 'done');
      } catch (e) {
        // Its answer may have been lost on the way, or another window was faster: then it has gone all the same.
        const gone = await api<AppDetail>('GET', pathOf(a)).then(wentIn, () => null);
        tell(a.id, gone ? 'done' : gone === null && unsure(e) ? 'unsure' : e instanceof ApiError && ['blocked', 'changed'].includes(e.code) ? 'blocked' : { error: e });
      }
    }
    await invalidate();
    setBusy(false);
    // What went wrong must not lie out of sight below what went well.
    requestAnimationFrame(() => rows.current?.querySelector('.ch-out:is(.bad, .warn)')?.closest('li')?.scrollIntoView({ block: 'nearest' }));
  };

  const over = !!sent && !busy && !left.length && !lost.length;
  return (
    <Sheet
      title={!sent || busy ? t(ready.length || loading ? 'send_title' : 'send_none') : done === ready.length ? t('done_title') : !done && lost.length === ready.length ? t('unsure_title') : t('done_some', { done, n: ready.length })} onClose={onClose} wide
      foot={over
        ? <Btn onClick={() => { onClose(); void go('/apps'); }}>{t('done_btn')}</Btn>
        : <><Btn kind="line" onClick={onClose}>{c(sent ? 'close' : 'cancel')}</Btn>{ready.length > 0 && (!sent || busy || left.length > 0) && <Btn icon="paper-plane-tilt" busy={busy} disabled={!online || loading || !person} onClick={() => void send()}>{sent && !busy ? t('resend') : t('send_btn', { n: left.length || ready.length })}</Btn>}</>}
    >
      <div className="ch-send">
        {wrong ? <ErrorLine error={wrong} /> : loading && <div role="status" aria-label={c('loading')}><Skeleton lines={5} /></div>}
        {ready.length > 0 && !loading && (
          <>
            <div className="ch-how">
              <p><b>{t(sent && !busy ? 'not_yet' : own ? 'own_1' : 'us_1')}</b></p>
              {own && <p>{t(us ? 'both_2' : 'own_2')}</p>}
            </div>
            {!sent && (
              <Facts items={[[words(ready[0])('send_name'), person ? <>{person.surname} {person.given}<small className="ap-check">{words(ready[0])('send_check')} <Link className="link" to="/profile/person">{words(ready[0])('correct')}</Link></small></> : '…']]} />
            )}
            <ul className="ch-go" ref={rows}>{ready.map((a) => <Going key={a.id} a={a} out={out.get(a.id)} />)}</ul>
          </>
        )}
        {waiting.length > 0 && !loading && (
          <section>
            <h3 className="h3">{t('not_ready', { n: waiting.length })}</h3>
            <p className="muted">{t('not_ready_text')}</p>
            <ul className="ch-go">{waiting.map((a) => <Waiting key={a.id} a={a} />)}</ul>
          </section>
        )}
        {!online && <p className="muted">{c('offline')}</p>}
      </div>
    </Sheet>
  );
}

function Head({ a }: { a: AppDetail }) {
  const f = useFmt();
  return <><b>{a.university.name}</b><span className="muted">{f.text(a.program.name)}{a.term && `, ${f.term(a.term)}`}</span></>;
}
function Going({ a, out }: { a: AppDetail; out?: Out }) {
  const t = useT(choose);
  const words = useWords()(a);
  const error = useErrorText();
  const name = useItemName();
  const goes = groupsOf(a.items.filter((i) => i.doc_id && !isBroken(i)));
  return (
    <li data-app={a.id}>
      <Tile word={a.university.slug} size={44} />
      <div>
        <Head a={a} />
        {out && (
          <span role="status" className={`ch-out ${out === 'done' ? 'ok' : isBad(out) ? 'bad' : out === 'unsure' ? 'warn' : ''}`}>
            {out === 'busy' ? <Spinner size={18} /> : <Icon name={out === 'done' ? 'check-circle/fill' : out === 'wait' ? 'clock' : out === 'unsure' ? 'question' : 'warning-circle/fill'} size={20} />}
            <span>{typeof out === 'object' ? t('o_failed', { why: small(error(out.error)) }) : t(`o_${out}`)}</span>
          </span>
        )}
        {(!out || out === 'done') && <span>{isOwn(a) ? t('to_own', { where: whereOf(words, a) }) : t('to_us')}</span>}
        {!out && <Fold title={t('what_goes', { n: goes.length })}><ul className="ap-goes">{goes.map(([i, ...parts]) => <li key={i.key}><Icon name="check" size={18} /><span>{name(i)}{parts.map((x) => <small key={x.key}>{name(x, true)}</small>)}</span></li>)}</ul></Fold>}
      </div>
      {isBad(out) && <Btn kind="soft" size="s" to={`/apps/${a.id}`}>{t('open')}</Btn>}
    </li>
  );
}
function Waiting({ a }: { a: AppDetail }) {
  const t = useT(choose);
  const name = useItemName();
  const field = useT(fields);
  const lacks = a.blocks.map((b) =>
    b === 'documents' ? t('l_docs', { list: blockers(a.items).map((i) => small(name(i))).join(', ') })
    : b === 'profile' ? t('l_fields', { list: a.missing.map((x) => small(field(x as FieldPath))).join(', ') })
    : t(`l_${b}`));
  // Only the profile is in the way: then straight there, and back to the application.
  const profile = a.blocks.length === 1 && a.blocks[0] === 'profile';
  return (
    <li data-app={a.id}>
      <Tile word={a.university.slug} size={44} />
      <div><Head a={a} />{lacks.map((x) => <span key={x}>{x}</span>)}</div>
      <Btn kind="soft" size="s" aria-label={`${t(profile ? 'fix_it' : 'open')}: ${a.university.name}`} to={profile ? fillIn(sectionOf(a.missing[0]), a.id) : `/apps/${a.id}`}>{t(profile ? 'fix_it' : 'open')}</Btn>
    </li>
  );
}
