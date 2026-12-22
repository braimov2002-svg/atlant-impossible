// Mail from universities to a student's own address, <name>@INBOX_DOMAIN: whose it is,
// which application it is about, what it seems to say, and the papers that came with it.
import PostalMime, { type Attachment } from 'postal-mime';
import { FILE_MAX } from '../shared/limits';
import type { Lang } from '../shared/names';
import type { Status } from '../shared/status';
import { limit } from './access';
import { canSeal } from './crypto';
import { deliverAlone } from './daily';
import { all, cut, first, longText, text, type Bindings } from './db';
import { sniff } from './files';
import { addLetter, MAX_FILES, MAX_TOGETHER, type NewLetter } from './letters';
import { mailAddress } from './mail';
import { staffFor } from './notices';

const MAX_MAIL = 20 * 1024 * 1024;
const MAX_TEXT = 20_000;
// Anybody can write to these addresses: one student's mail must not fill the database of all.
const MAX_A_DAY = 40;
/** Files from all mails of a student together: beside the student's own room for documents, not out of it. */
const MAX_KEPT = 40 * 1024 * 1024;

/**
 * A refusal (setReject) sends the letter back to the university for good, so it is only for
 * what will never work. When the database fails or too much comes at once this throws, and the
 * sender tries again later.
 */
export async function onEmail(message: ForwardableEmailMessage, env: Bindings): Promise<void> {
  const db = env.DB;
  const [, name, domain] = /^([^@+]+)(?:\+[^@]*)?@(.+)$/.exec(message.to.trim().toLowerCase()) ?? [];
  const messageId = text(message.headers.get('message-id'), 500) || null;
  const student =
    env.INBOX_DOMAIN && domain === env.INBOX_DOMAIN.toLowerCase()
      ? await first<{ id: number; name: string; lang: Lang; known: number; kept: number; busy: number }>(
          db,
          `SELECT u.id, u.name, u.lang, EXISTS (SELECT 1 FROM letters l WHERE l.user_id = u.id AND l.message_id = ?) AS known,
                  (SELECT coalesce(sum(size), 0) FROM files WHERE user_id = u.id AND uploaded_by IS NULL) AS kept,
                  EXISTS (SELECT 1 FROM applications WHERE user_id = u.id AND status != 'draft') AS busy
             FROM users u WHERE u.inbox = ? AND u.role = 'student' AND u.active = 1`,
          messageId, name,
        )
      : null;
  if (!student) return message.setReject('Unknown address');
  if (message.rawSize > MAX_MAIL) return message.setReject('Message too large');
  if (!canSeal(env)) return message.setReject('Mailbox not available');
  if (student.known) return;
  await limit(db, `inbox:${student.id}`, MAX_A_DAY, 24 * 60);

  const raw = await new Response(message.raw).arrayBuffer();
  const mail = await PostalMime.parse(raw).catch(() => null);
  if (!mail) return message.setReject('Message cannot be read');

  const address = mail.from?.address ?? '';
  // Our own notices: an account whose e-mail is its own inbox would write to itself for ever.
  if (address && address.toLowerCase() === mailAddress(env).toLowerCase()) return message.setReject('Unknown address');

  const plain = longText(mail.text?.slice(0, 10 * MAX_TEXT), MAX_TEXT);
  // A short plain part may only ask for a program that shows html.
  const marked = plain.length < 200 ? htmlText(mail.html ?? '') : '';
  const words = marked.length > 2 * plain.length ? marked : plain;
  // The name is cut by itself: a long one must not push the address out of sight.
  const who = text(mail.from?.name, 100);
  const from = text(who && address && who !== address ? `${who} <${address}>` : address || who || message.from, 500);
  const subject = text(mail.subject) || text(words, 80) || from;

  const apps = await all<App>(
    db,
    `SELECT a.id, a.staff_id, a.app_number, json_extract(a.uni, '$.name') AS uni, json_extract(n.data, '$.website') AS website,
            (a.status IN ('sent', 'mailed', 'review', 'interview', 'waitlist', 'accepted', 'enrolled') OR (a.status IN ('fix', 'preparing') AND a.sent_at IS NOT NULL)) AS away
       FROM applications a JOIN institutions n ON n.id = a.university_id WHERE a.user_id = ?`,
    student.id,
  );
  const { app: a, sure } = applicationOf(apps, `${subject}\n${words}`, [address, message.from]);
  const staff = await staffFor(db, student.id, a?.staff_id ?? null);
  const letter = (room: number): NewLetter => {
    const { files, left } = sortOut(mail.attachments, room);
    const note = left.length ? `${LEFT[student.lang]}: ${left.join(', ')}` : '';
    return {
      studentId: student.id, applicationId: a?.id ?? null, source: 'mail', from, subject, files, messageId,
      body: [cut(words, MAX_TEXT - note.length), note].filter(Boolean).join('\n\n'),
      suggested: suggestStatus(text(mail.subject), words),
      notices: [
        // Anybody can write a name into a mail. Where only our guess speaks for the university, the title is the sender's address.
        { to: student.id, kind: 'letter', params: sure ? { uni: a!.uni, subject } : { uni: '', subject: `${address || message.from}: ${subject}` }, link: a ? `/apps/${a.id}` : '/apps' },
        ...staff.map((to) => ({ to, kind: 'new_letter' as const, params: { student: student.name, subject }, link: a ? `/staff/queue/${a.id}` : `/staff/students/${student.id}` })),
      ],
    };
  };
  // Nobody writes to a student who has handed nothing in yet, except by mistake or to fill our database.
  const id = await addLetter(env, letter(student.busy ? Math.min(MAX_TOGETHER, MAX_KEPT - student.kept) : 0)).catch((err) => {
    // Files are refused before the database is quite full, and that does not pass by itself: the words still fit.
    if (err?.message !== 'no_room') throw err;
    return addLetter(env, letter(0));
  });
  // The letter is safe now; trouble with telling people must not send it back.
  if (id) await deliverAlone(env, [student.id, ...staff], 5).catch((err) => console.error('letter', err));
}

// --- which application ---------------------------------------------------

interface App {
  id: number;
  staff_id: number | null;
  app_number: string;
  uni: string;
  website: string | null;
  /** At a university now. */
  away: number;
}

/** The part of a domain that has one owner: grad.sejong.ac.kr → sejong.ac.kr, www.tum.de → tum.de. */
export function registrable(host: string): string {
  const parts = host.toLowerCase().split('.');
  const shared = parts.at(-1)!.length === 2 && /^(ac|co|com|edu|go|gob|gov|ne|net|or|org|re)$/.test(parts.at(-2) ?? '');
  return parts.slice(shared ? -3 : -2).join('.');
}
const siteOf = (url: string | null) => (url && URL.canParse(url) ? registrable(new URL(url).hostname) : '');

/** Whether the number stands in the text by itself and not as a part of a longer one. */
function mentions(words: string, number: string): boolean {
  if (number.length < 4) return false;
  for (let at = words.indexOf(number); at >= 0; at = words.indexOf(number, at + 1)) {
    if (!/[a-z0-9]/.test((words[at - 1] ?? '') + (words[at + number.length] ?? ''))) return true;
  }
  return false;
}

/** By its number, else by the sender's domain, else (not sure) the only one that is at a university. */
function applicationOf(apps: App[], words: string, senders: string[]): { app: App | null; sure: boolean } {
  const only = (list: App[]) => {
    const rest = list.length > 1 ? list.filter((a) => a.away) : list;
    return rest.length === 1 ? rest[0] : null;
  };
  const low = words.toLowerCase();
  const named = apps.filter((a) => mentions(low, a.app_number.trim().toLowerCase()));
  const domains = senders.map((s) => registrable(/@([^@\s>]+)$/.exec(s)?.[1] ?? '')).filter(Boolean);
  const near = (list: App[]) => list.filter((a) => domains.includes(siteOf(a.website)));
  const known = (app: App | null) => ({ app, sure: !!app });
  // Two universities may count alike: then the sender says which of them it is.
  if (named.length) return known(only(named) ?? only(near(named)));
  const theirs = near(apps);
  if (theirs.length) return known(only(theirs));
  return { app: only(apps.filter((a) => a.away)), sure: false };
}

// --- what came with it ---------------------------------------------------

const LEFT: Record<Lang, string> = {
  uz: 'Saqlanmadi (bir xatdan 5 tagacha PDF yoki rasm, jami 10 MB gacha, hamma xatlardan 40 MB gacha olinadi)',
  ru: 'Не сохранены (из письма берём до 5 PDF или изображений, вместе до 10 МБ, из всех писем до 40 МБ)',
  en: 'Not kept (up to 5 PDFs or pictures are taken from a letter, 10 MB together, 40 MB from all letters)',
};
/** A picture inside the text that is smaller than this is a logo. */
const LOGO = 30_000;

/** The files that can be kept in `room` bytes, and the names of the others. */
function sortOut(list: Attachment[], room: number) {
  const files: NewLetter['files'] = [];
  const left: string[] = [];
  let sum = 0;
  const all = list
    // Digital signatures of the sender are no papers.
    .filter((a) => !/(pkcs7|pgp)-(signature|keys)$/.test(a.mimeType))
    .map((a) => ({
      name: a.filename ?? '',
      type: a.mimeType,
      inside: !!a.related && a.mimeType.startsWith('image/'),
      bytes: typeof a.content === 'string' ? new TextEncoder().encode(a.content) : new Uint8Array(a.content),
    }))
    .filter((f) => !f.inside || f.bytes.length >= LOGO)
    .sort((x, y) => Number(x.inside) - Number(y.inside));
  for (const { name, type, bytes } of all) {
    if (files.length < MAX_FILES && bytes.length <= FILE_MAX && sum + bytes.length <= room && sniff(bytes)) {
      files.push({ name, bytes });
      sum += bytes.length;
    } else if (left.length < 20) left.push(text(name, 100) || type);
  }
  return { files, left };
}

// --- html ----------------------------------------------------------------

const SIGNS: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', ndash: '–', mdash: '—',
  hellip: '…', bull: '•', middot: '·', copy: '©', reg: '®', trade: '™', euro: '€', pound: '£', deg: '°', szlig: 'ß', shy: '', zwj: '', zwnj: '',
};
const MARKS: Record<string, string> = { acute: '\u0301', grave: '\u0300', circ: '\u0302', uml: '\u0308', tilde: '\u0303', cedil: '\u0327', ring: '\u030a', caron: '\u030c' };

const decode = (s: string) =>
  s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));/gi, (whole, dec: string, hex: string, name: string) => {
    if (name) {
      const accent = /^([a-z])(acute|grave|circ|uml|tilde|cedil|ring|caron)$/i.exec(name);
      return SIGNS[name.toLowerCase()] ?? (accent ? (accent[1] + MARKS[accent[2].toLowerCase()]).normalize('NFC') : whole);
    }
    const n = dec ? Number(dec) : parseInt(hex, 16);
    return n > 0 && n < 0x110000 && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : '';
  });

/** Where the tag that starts at `i` ends: a '>' inside a quoted value does not end it. */
function tagEnd(html: string, i: number): number {
  for (let end = -1; ; ) {
    if (end < i) end = html.indexOf('>', i);
    if (end < 0) return html.length;
    const open = /=\s*(["'])/.exec(html.slice(i, end));
    const close = open ? html.indexOf(open[1], i + open.index + open[0].length) : -1;
    if (close < 0) return end;
    i = close + 1;
  }
}

const PARAGRAPH = /^(p|h[1-6]|table|ul|ol|blockquote|pre|section|article|header|footer)$/;
const LINE = /^(div|tr|li|hr|dt|dd|address|center|form)$/;
/** Signs without width or meaning, which mailers pad the preview of a letter with. */
const UNSEEN = /[\u00ad\u034f\u200b-\u200f\u2060\ufeff]/g;

/**
 * The words of an html letter in readable lines, with the addresses of its links. Read
 * from left to right once, so that no mail can be made to take long.
 */
export function htmlText(html: string): string {
  const out: string[] = [];
  let size = 0;
  // Due before the next word.
  let breaks = 0;
  let bullet = false;
  let space = false;
  let laidOut = false;
  let link: { href: string; label: string } | null = null;

  const put = (s: string) => (out.push(s), (size += s.length));
  const say = (s: string) => {
    const words = s.replace(UNSEEN, '').replace(/\s+/g, ' ');
    if (!words.trim()) return void (space ||= !!words);
    if (size) put(breaks ? '\n'.repeat(Math.min(breaks, 2)) : space || words[0] === ' ' ? ' ' : '');
    put((bullet ? '- ' : '') + words.trim());
    if (link) link.label += words;
    breaks = 0;
    bullet = false;
    space = words.endsWith(' ');
  };

  for (let at = 0; at < html.length && size < MAX_TEXT; ) {
    const lt = html.indexOf('<', at);
    const words = decode(html.slice(at, lt < 0 ? html.length : lt));
    (laidOut ? words.split('\n') : [words]).forEach((line, i) => (i && breaks++, say(line)));
    if (lt < 0) break;
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      at = end < 0 ? html.length : end + 3;
      continue;
    }
    const m = /^<(?:(\/?)([a-z][a-z0-9]*)|[/!?])/i.exec(html.slice(lt, lt + 20));
    if (!m) {
      say('<');
      at = lt + 1;
      continue;
    }
    at = tagEnd(html, lt) + 1;
    const open = !m[1];
    const tag = (m[2] ?? '').toLowerCase();
    if (open && /^(script|style|title)$/.test(tag)) {
      const end = new RegExp(`</${tag}`, 'gi');
      end.lastIndex = at;
      at = end.exec(html)?.index ?? html.length;
    } else if (tag === 'br') breaks++;
    else if (PARAGRAPH.test(tag)) breaks = Math.max(breaks, 2);
    else if (LINE.test(tag)) breaks = Math.max(breaks, 1);
    else if (/^t[dh]$/.test(tag)) space = true;
    else if (tag === 'a') {
      if (link?.href && link.label.trim() && !link.label.includes(link.href.replace(/^https?:\/\//i, '').replace(/\/$/, ''))) put(` (${link.href})`);
      link = open ? { href: decode(/\shref\s*=\s*["']?(https?:[^\s"'>]+)/i.exec(html.slice(lt, at))?.[1] ?? ''), label: '' } : null;
    }
    if (tag === 'li') bullet = open;
    if (tag === 'pre') laidOut = open;
  }
  return longText(out.join(''), MAX_TEXT);
}

// --- what it seems to say ------------------------------------------------

/** A sentence about what may happen and not about what has: "If you are admitted, …". */
const MAYBE = /\b(?:if|whether|once|unless|in case|should you|not yet)\b|\b(?:applicants|candidates|students|those) who\b|경우|여부/i;
/** In this order, each one taken out when found: so "not admitted", 불합격 and 예비합격 are gone before anything reads them as a yes. */
const HINTS: [Status, RegExp][] = [
  [
    'rejected',
    /\b(?:regret\w*|unfortunately|unsuccessful)\b|\b(?:not|cannot|unable to)(?: \w+){0,2} (?:admitted|selected|successful|offer)\b|\byou (?:have|are|were) not (?:been )?accepted\b|\bapplication(?: \w+){0,3} (?:rejected|declined|denied)\b|불\s?합격|합격(?:하|하시|되)지\s?(?:못|않)|유감|안타깝게도|아쉽게도/gi,
  ],
  ['waitlist', /\bwait(?:ing)?[- ]?list(?:ed)?\b|예비(?!\s?(?:과정|소집|대학|교육|신입생))(?:\s?합격자?)?/gi],
  ['accepted', /\badmitted\b(?! (?:students|applicants|candidates))|\byou (?:have been|are|were) accepted\b|\boffer(?:ed)?(?: \w+){0,2} admission\b|합격(?!자(?!로|입)|\s?(?:발표|기준))/gi],
  ['interview', /\binterviews?\b|면접/gi],
  ['fix', /\b(?:additional|missing|supplementary)(?: \w+)? documents?\b|\bdocuments?(?: \w+){0,3} missing\b|보완|추가\s?서류|서류\s?(?:누락|미비)/gi],
  ['review', /\breceived your(?: \w+){0,2} application\b|\bapplication(?: \w+){0,3} received\b|\bunder review\b|접수(?!\s?(?:번호|기간|처|마감|방법))/gi],
];

/** The status a letter hints at, for our staff to confirm; null when it says nothing clear. */
export function suggestStatus(subject: string, body: string): Status | null {
  let said = `${subject}\n${body}`
    // What the sender quotes was said by somebody else.
    .replace(/^>.*$/gm, '')
    // Mails break their lines anywhere: a small letter goes on with the sentence.
    .split(/(?<=[.!?。])\s+|\n(?![a-z])/)
    .filter((s) => !MAYBE.test(s))
    .join('\n')
    .replace(/[^\S\n]+|\n(?=[a-z])/g, ' ');
  const found = new Set<Status>();
  for (const [status, words] of HINTS) said = said.replace(words, () => (found.add(status), ' '));
  // Portals say this to everybody who has pressed "submit" too: next to another hint it is not clear.
  if (/\bcongratulations\b/i.test(said) && !found.has('accepted')) return found.size ? null : 'accepted';
  // That the application has arrived is often said first and contradicts nothing.
  if (found.size > 1) found.delete('review');
  return found.size === 1 ? [...found][0] : null;
}
