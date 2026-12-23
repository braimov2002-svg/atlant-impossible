// Which of the connections somebody has to look after. What was never connected is no trouble: the app works without it.
import { serverNow } from '../../../shared/dates';
import type { Connections, Notice } from '../../../shared/types';
import { useGet } from '../../data';

export const LINKS = '/admin/connections';
export type Trouble = 'files' | 'room' | 'mail' | 'job';

const HOUR = 3_600_000;
const since = (at: string) => +serverNow() - Date.parse(`${at.replace(' ', 'T')}Z`);
/** The job runs every ten minutes; two hours without it are no accident any more. */
export const jobLate = (at: string | null) => !!at && since(at) > 2 * HOUR;
/** In the database new papers are refused from 420 of its 500 MB on: this leaves time to act. */
export const roomLow = ({ on, used_mb, limit_mb }: Connections['files']) => on && used_mb >= limit_mb * 0.7;

/** When this browser last saw a letter go out: a refusal before that is history. */
const PROVEN = 'apply_mail_ok';
export function mailProven() {
  try {
    localStorage.setItem(PROVEN, String(Date.now()));
  } catch {
    // A browser that keeps nothing: the refusal stays in sight until it is two days old.
  }
}
const provenAt = () => {
  try {
    return Number(localStorage.getItem(PROVEN));
  } catch {
    return 0;
  }
};
/** The last time the mail service sent us away, if that was in these two days and nothing has gone out since. */
const refusedAt = (c: Connections, notices: Notice[]) => {
  const last = notices.find((n) => n.kind === 'mail_refused');
  if (!last || !c.mail.on || !(c.mail.queued || c.mail.failed)) return null;
  const ago = since(last.created_at);
  return ago < 48 * HOUR && Date.now() - ago > provenAt() ? last.created_at : null;
};

/** The connections, and whether the mail is being refused. Only an admin may ask. */
export function useLinks(admin = true) {
  const links = useGet<Connections>(admin ? LINKS : null);
  const news = useGet<{ notifications: Notice[] }>(admin ? '/notifications' : null);
  return { links, refused: links.data && news.data ? refusedAt(links.data, news.data.notifications) : null };
}

export function useTroubles(admin = true): Trouble[] | undefined {
  const { links: { data: c }, refused } = useLinks(admin);
  return c && [!c.files.on && 'files', roomLow(c.files) && 'room', refused && 'mail', jobLate(c.job_at) && 'job'].filter((x): x is Trouble => !!x);
}
