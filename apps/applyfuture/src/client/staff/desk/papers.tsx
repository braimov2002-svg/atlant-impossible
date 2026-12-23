// The papers of a case: which of them are right, and everything one can do with each.
import { useState } from 'react';
import type { Item } from '../../../shared/checklist';
import { tashkentToday } from '../../../shared/dates';
import type { AppDetail, DocInfo, StudentDetail } from '../../../shared/types';
import { ApiError } from '../../api';
import { useFmt, useT } from '../../context';
import { useAction } from '../../data';
import { desk } from '../../i18n/desk';
import { useNeedName } from '../../papers/needed';
import { isOpen, titleOf } from '../../papers/plan';
import { Link, useRoute } from '../../router';
import { DOC_ICON, DocState } from '../../ui/docs';
import { Btn, ErrorLine, Icon, IconBtn, Section } from '../../ui/kit';
import { UploadSheet, type UploadWhat } from '../../ui/upload';
import { isOurs, isTheirs } from './words';
import { zipOf } from './zip';

/** Each paper once, in the order of the list: one may stand at two lines. */
export function papersOf(items: Item[]) {
  const seen = new Set<number>();
  return items.filter((i) => i.doc_id !== null && !seen.has(i.doc_id) && seen.add(i.doc_id));
}

/** The address of the checking view, at a paper or at the first that nobody has looked at. */
export function useCheckLink() {
  const { path, query } = useRoute();
  return (key: string) => {
    const q = new URLSearchParams(query);
    q.set('check', key);
    return `${path}?${q}`;
  };
}

/** The name of a line; a certificate is called by its exam once it is here. */
export function useItemName(docs: DocInfo[] | undefined) {
  const name = useNeedName();
  return (i: Item) => name({ ...i, about: docs?.find((d) => d.id === i.doc_id)?.about ?? '', for: [] });
}

/** Whether we know what this programme asks for; otherwise its list holds what is usually wanted. */
export const isListed = (a: AppDetail) => a.full_program.docs.length > 0;

/** It went to the university with the application. What came after that still has to be looked at and sent on. */
const went = (a: AppDetail, i: Item, docs: DocInfo[] | undefined) => {
  const sent = !isOurs(a) && a.line.find((s) => s.key === 'sent')?.at;
  const came = docs?.find((d) => d.id === i.doc_id)?.created_at;
  return !!sent && !i.later && !(came && came > sent);
};

export function PaperState({ i, gone, theirs }: { i: Item; gone?: boolean; /** The student submits it: no paper waits for us any more. */ theirs?: boolean }) {
  const t = useT(desk);
  if (i.state === 'uploaded' && gone) return <span className="doc-state off"><Icon name="paper-plane-tilt" size={18} />{t('p_gone')}</span>;
  // «Uploaded» is good news for the student; for us it is work.
  if (i.state === 'uploaded' && !theirs) return <span className="doc-state need"><Icon name="magnifying-glass" size={18} />{t('to_check')}</span>;
  return i.state === 'staff' && !i.direct ? <span className="doc-state off"><Icon name="pencil-simple" size={18} />{t(theirs ? 'they_fill' : 'we_fill')}</span> : <DocState state={i.state} later={i.later} direct={i.direct} quiet={theirs} />;
}

/** When and how the university wants it: a scan or the paper itself, now or later. */
export function useWish() {
  const t = useT(desk);
  return (i: Item) => [i.original && t('p_original'), i.after && t('p_after'), i.later && t('p_later'), !i.required && i.state !== 'optional' && t('p_optional')].filter(Boolean).join(' ');
}

/** The university keeps what it was sent: after that a new paper counts only where one is still awaited or was refused. What somebody else sends never passes through our hands. */
const takes = (a: AppDetail, i: Item) => !i.direct && (isOurs(a) || a.status === 'fix' || (!['declined', 'rejected', 'withdrawn'].includes(a.status) && (isOpen(i) || (i.later && i.state === 'uploaded'))));

export function PapersPart({ a, who }: { a: AppDetail; who: StudentDetail | undefined }) {
  const t = useT(desk);
  const f = useFmt();
  const name = useItemName(who?.documents);
  const wish = useWish();
  const link = useCheckLink();
  const { busy, error, run } = useAction();
  const [n, setN] = useState(0);
  const [adding, setAdding] = useState<Item | null>(null);
  const here = papersOf(a.items);
  const [all, setAll] = useState(false);
  const state = (i: Item) => ({ i, gone: went(a, i, who?.documents), theirs: isTheirs(a) });
  // Once the application is out, only what is still to come, or came later, asks for anything.
  const few = isOurs(a) || a.status === 'fix' || all ? a.items : a.items.filter((i) => takes(a, i) || (i.state === 'uploaded' && !state(i).gone));
  const zip = () => who && run(() => zipOf(a, who, here, setN));
  // Which paper it was says more than that something went wrong.
  const failed = error instanceof ApiError && error.code === 'zip_file' ? t('zip_failed', { doc: name(error.data.item as Item) }) : null;
  const what = (i: Item): UploadWhat => {
    const old = who?.documents.find((d) => d.id === i.doc_id);
    const ended = old?.expires_on && old.expires_on < tashkentToday() ? old.expires_on : undefined;
    return {
      type: i.type, part: i.part, langs: i.langs, tests: i.tests, note: i.note, replaces: i.doc_id ?? undefined, reason: i.reason, about: i.about ?? old?.about,
      here: who?.documents.flatMap((d) => (d.type === 'language_cert' && d !== old && d.about) || []),
      title: old?.title || (i.type === 'other' ? titleOf(f.text(i.note)) : ''), expires: (i.type === 'passport' && who?.profile.person.passport_expires) || ended,
    };
  };
  return (
    <Section
      id="dk-papers" title={t('papers')}
      action={here.length > 0 && <Btn kind="soft" size="s" icon="download-simple" busy={busy} disabled={!who} onClick={() => void zip()}>{busy ? t('zip_busy', { n: n + 1, total: here.length }) : t('zip')}</Btn>}
    >
      {failed ? <p className="field-error" role="alert"><Icon name="warning-circle/fill" size={18} />{failed}</p> : <ErrorLine error={error} />}
      {/* While it is being submitted, this is the first thing to do «before»; afterwards it is too late. */}
      {!isListed(a) && ['draft', 'submitted', 'fix'].includes(a.status) && <p className="muted">{t('unlisted')}</p>}
      <ul className="rows">
        {few.map((i) => {
          const title = name(i);
          const more = i.state === 'rejected' ? i.reason : i.ends ? t('p_ends', { day: f.day(i.ends) }) : '';
          const wanted = [wish(i), i.usual && isListed(a) && t('p_usual')].filter(Boolean).join(' ');
          return (
            <li key={i.key} className="row dk-paper">
              <Icon name={DOC_ICON[i.type]} size={26} />
              <span className="row-main">
                <span className="row-title">{i.doc_id ? <Link className="dk-open" to={link(i.key)}>{title}</Link> : title}</span>
                <PaperState {...state(i)} />
                {more && <span className="dk-why">{more}</span>}
                {wanted && <span className="row-sub">{wanted}</span>}
                {i.direct && i.note && <span className="row-sub">{t('p_direct', { note: f.text(i.note) })}</span>}
              </span>
              <span className="dk-acts">
                {i.doc_id && <IconBtn icon="download-simple" label={t('download_of', { doc: title })} href={`/api/documents/${i.doc_id}/file?download=1`} download />}
                {takes(a, i) && <IconBtn icon={i.doc_id ? 'swap' : 'upload-simple'} label={t(i.doc_id ? 'replace_of' : 'upload_of', { doc: title })} onClick={() => setAdding(i)} />}
              </span>
            </li>
          );
        })}
      </ul>
      {few.length < a.items.length && (
        <div className="stack g12">
          {!few.length && <p className="muted">{t('papers_gone')}</p>}
          <div><Btn kind="line" size="s" onClick={() => setAll(true)}>{t('show_all')}</Btn></div>
        </div>
      )}
      {adding && (
        <UploadSheet student={a.student!.id} what={what(adding)} about={<p>{t('upload_for', { name: a.student!.name })}</p>} onClose={() => setAdding(null)} />
      )}
    </Section>
  );
}
