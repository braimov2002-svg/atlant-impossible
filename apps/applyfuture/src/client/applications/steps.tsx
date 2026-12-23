// What is to be done at the university's own door, in order, and what lies ready for each of it (guide.tsx shows it).
import type { ReactNode } from 'react';
import type { Item } from '../../shared/checklist';
import type { Profile } from '../../shared/profile';
import { inUsd } from '../../shared/rounds';
import type { AppDetail, DocInfo } from '../../shared/types';
import { makeFmt, useApp, useFmt, useMe } from '../context';
import { useGet } from '../data';
import { useHead, useProfile } from '../matches';
import { Link } from '../router';
import { DOC_ICON } from '../ui/docs';
import { Btn, CopyBtn, Icon, IconBtn, Section, Show } from '../ui/kit';
import { useItemName, type PaperActs } from './papers';
import { useTicks } from './ticks';
import { Lines, TypingPart } from './typing';
import { useWords } from './words';
import { papersOf, useZip } from './zip';

export type StepKey = 'notes' | 'page' | 'account' | 'form' | 'papers' | 'fee' | 'submit';
export interface Step {
  key: StepKey;
  title: string;
  /** What to know: a sentence or two each. */
  says: ReactNode[];
  /** The button that does it. */
  does?: ReactNode;
  /** What lies ready for it: below or, on a computer, beside the steps. */
  ready?: ReactNode;
  /** What is pressed at the end of it: «Done», as only the student can tell, or a button of its own. */
  end?: ReactNode;
}

/** «apply.example.ac.kr» */
function hostOf(url: string) {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url;
  }
}
/** Most mailboxes take 25 MB, and a file grows by a third on its way through the mail. */
const MAIL_MAX = 18 * 1024 * 1024;

export function useSteps({ a, acts, ask, sent, tick, beside }: {
  a: AppDetail; acts: Pick<PaperActs, 'open'>; ask: () => void; sent: () => void; tick: (key: StepKey) => void; beside: boolean;
}): Step[] {
  const t = useWords()(a);
  const f = useFmt();
  const me = useMe();
  const { online } = useApp();
  const name = useItemName();
  const rates = useHead().data?.rates ?? {};
  const profile = useProfile();
  const mine = useGet<{ documents: DocInfo[] }>('/documents');
  const docs = mine.data?.documents ?? [];
  const who = profile.data && (mine.data || mine.error) ? { name: me.name, profile: profile.data.profile, documents: docs } : undefined;
  const zip = useZip(a, who, name);
  const typed = useTicks(`typed ${a.id}`);

  const { url, fee, originals } = a.apply;
  const { method } = a.program;
  const site = method === 'portal' || method === 'national';
  const names = (items: Item[]) => items.map((i) => name(i)).join(', ');
  const some = (...said: (string | false | 0 | null | undefined)[]) => said.filter(Boolean).join(' ');
  const papers = papersOf(a.items);
  const size = papers.reduce((sum, i) => sum + (docs.find((d) => d.id === i.doc_id)?.size ?? 0), 0);
  const blanks = a.items.filter((i) => i.staff && !i.direct);
  const post = originals ? names(a.items.filter((i) => i.original === true && !i.staff)) : '';
  const until = a.full_program.intakes.find((i) => i.term === a.term)?.docs_by ?? a.close_on;
  const usd = fee && fee.currency !== 'USD' && inUsd(fee.amount, fee.currency, rates);
  const notes = f.text(a.full_program.notes);

  const done = (key: StepKey, kind?: 'line') => <Btn size="l" kind={kind} onClick={() => tick(key)}>{t('done')}</Btn>;
  const open = t(method === 'national' ? 'open_portal' : 'open_here');
  const page = !!url && <Btn kind="quiet" size="s" icon="globe-simple" href={url}>{open}</Btn>;
  const again = site && page;
  const pages = {
    portal: { title: t('s_page'), says: [t('s_page_text', { host: hostOf(url) }), url === a.website && t('s_page_site')] },
    national: { title: t('s_national'), says: [t('s_national_text', { host: hostOf(url) })] },
    email: { title: t('s_address'), says: [t('s_address_email', { host: hostOf(url) })] },
    post: { title: t('s_address'), says: [t('s_address_post', { host: hostOf(url) })] },
    '': { title: t('s_open'), says: [t('s_open_text', { host: hostOf(url) })] },
  };
  const list = !papers.length ? <p className="muted">{t('no_papers')}</p> : (
    <ul className="rows gd-papers">
      {papers.map((i) => {
        const doc = docs.find((d) => d.id === i.doc_id);
        return (
          <li key={i.key} className="row ap-paper">
            <Icon name={DOC_ICON[i.type]} size={26} />
            <span className="row-main">
              <button type="button" className="row-title gd-open" onClick={() => acts.open(i)}>{name(i)}</button>
              {doc && <span className="row-sub">{doc.mime.split('/')[1].replace('jpeg', 'jpg').toUpperCase()}, {f.size(doc.size)}</span>}
            </span>
            <IconBtn icon="download-simple" label={t('download_of', { doc: name(i) })} href={`/api/documents/${i.doc_id}/file?download=1`} download />
          </li>
        );
      })}
    </ul>
  );

  return [
    ...(notes ? [{ key: 'notes' as const, title: t('s_notes'), says: [notes], end: done('notes') }] : []),
    url
      // Opening it is all there is to do; the link has to go first.
      ? { key: 'page', ...pages[method], does: <Btn size="l" icon="globe-simple" href={url} onClick={() => setTimeout(() => tick('page'))}>{open}</Btn> }
      : { key: 'page', title: pages[method].title, says: [t('no_page')], does: <Btn size="l" icon="chat-circle-text" onClick={ask}>{t('ask')}</Btn>, end: done('page', 'line') },
    ...(site ? [{ key: 'account' as const, title: t('s_account'), says: [t('s_account_text'), <CopyBtn key="email" text={me.email} kind="soft">{me.email}</CopyBtn>, again], end: done('account') }] : []),
    {
      key: 'form', title: t(method === 'email' || method === 'post' ? 's_forms' : 's_form'), end: done('form'),
      says: [
        some(method === 'national' && t('s_form_pick', { uni: a.university.name, program: f.text(a.program.name) }), t('s_form_text'), method === 'post' && t('s_form_print')),
        blanks.length > 0 && t('s_form_blanks', { docs: names(blanks) }), again,
      ],
      ready: (
        <Show q={profile} lines={8}>
          {(p) => (
            <div className="stack g8">
              <TypingPart a={a} who={{ email: me.email, phone: '', profile: p.profile }} ticks={typed} bare={!beside} />
              <p className="small"><Link className="link" to="/profile">{t('s_profile')}</Link></p>
            </div>
          )}
        </Show>
      ),
    },
    {
      key: 'papers', title: t(site || !method ? 's_papers' : method === 'post' ? 's_print' : 's_download'), does: zip.button({ size: 'l' }), end: done('papers', papers.length ? 'line' : undefined),
      says: [
        papers.length > 0 && some(t('s_zip'), (site || !method) && t('s_zip_one')), method === 'email' && size > MAIL_MAX && t('s_zip_big', { size: f.size(size) }),
        method === 'post' && post && t('s_originals', { docs: post }), again,
      ],
      ready: beside ? <Section title={t('docs')} action={zip.button({ kind: 'soft', size: 's' })}>{zip.failed}{list}</Section> : <>{zip.failed}{list}</>,
    },
    ...(fee?.amount === 0 ? [] : [{
      key: 'fee' as const, title: fee ? t('s_fee', { fee: f.money(fee.amount, fee.currency) }) : t('s_fee_open'), end: done('fee'),
      says: [some(!fee ? t('s_fee_open_text') : fee.proof.term ? t('s_fee_term', { term: f.term(fee.proof.term) }) : usd && `${f.usd(usd)}.`, t('s_fee_text')), page],
    }]),
    {
      key: 'submit', title: t(method === 'email' ? 's_send' : method === 'post' ? 's_parcel' : 's_submit'),
      says: [
        some(fee?.amount === 0 && t('no_fee_text'), t(method === 'email' ? 's_send_text' : method === 'post' ? 's_parcel_text' : 's_submit_text'), method === 'post' && until && t('arrive_by', { day: f.day(until) })),
        method !== 'post' && post && some(t('then_post', { docs: post }), until && t('arrive_by', { day: f.day(until) })), again, !online && t('online_only'),
      ],
      ready: method === 'email' && who && <Letter a={a} profile={who.profile} titled={beside} />,
      end: <Btn size="l" icon="check" disabled={!online} onClick={sent}>{t('sent_btn')}</Btn>,
    },
  ];
}

/** The email itself, in the language every admissions office reads. */
function Letter({ a, profile: { person: p }, titled }: { a: AppDetail; profile: Profile; titled: boolean }) {
  const t = useWords()(a);
  const en = makeFmt('en');
  const who = [p.given, p.surname].filter(Boolean).join(' ');
  const what = `${en.text(a.program.name)}${a.major ? ` (${a.major})` : ''}`;
  const text = [
    'Dear Admissions Office,',
    `I would like to apply to ${a.university.name} for ${what}, starting in ${en.term(a.term)}. My documents are attached.`,
    [`Name: ${who}`, p.birth_date && `Date of birth: ${p.birth_date}`, p.phone && `Phone: ${p.phone}`].filter(Boolean).join('\n'),
    'Please let me know that you have received this application, and its number if there is one.',
    `Kind regards,\n${who}`,
  ].join('\n\n');
  return (
    <Section title={titled && t('mail')}>
      <div className={`gd-letter ${titled ? '' : 'ty-bare'}`}>
        <Lines list={[{ key: 'mail.subject', label: t('mail_subject'), values: [`Application for ${what}, ${en.term(a.term)}: ${who}`] }]} />
        <p lang="en">{text}</p>
        <div><CopyBtn text={text} kind="soft">{t('mail_copy')}</CopyBtn></div>
      </div>
    </Section>
  );
}
