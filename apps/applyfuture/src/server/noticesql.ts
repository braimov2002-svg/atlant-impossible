// Notifications as mere SQL, apart from those who carry them out (notices.ts): scripts load this without the mail and the push.
import type { NoticeKind } from '../shared/notify';
import { stmt, type P } from './db';

/** mail, mail_next, push: by mail to whoever wants that and has a proven address, and on their devices (`wake`). */
export const ways = (mail = true) =>
  `${mail ? 'CASE WHEN u.mail_on = 1 AND u.email_verified = 1 THEN 1 ELSE 0 END' : '0'}, datetime('now'), EXISTS (SELECT 1 FROM push_subs ps WHERE ps.user_id = u.id)`;

/** One notification for everybody a query finds, each time only once. All pieces are SQL; `u` is who hears of it, and a word that is NULL is left out. Answers their ids. */
export const noticesFor = (db: D1Database, n: { kind: NoticeKind; params: string; link: string; once: string; from: string }, ...values: P[]) =>
  stmt(
    db,
    `INSERT INTO notifications (user_id, kind, params, link, once, mail, mail_next, push)
     SELECT u.id, '${n.kind}', json_patch('{}', json_object(${n.params})), ${n.link}, '${n.kind}:' || ${n.once}, ${ways()}
       FROM ${n.from}
     ON CONFLICT (once) DO NOTHING RETURNING user_id`,
    ...values,
  );

/** To whoever waits for a country: it is open and there is an institution to see. Then they wait no longer: should it close once more, they can ask again. */
export const openedFor = (db: D1Database, code: string) => [
  noticesFor(
    db,
    {
      kind: 'country_open', params: `'name', CASE u.lang WHEN 'uz' THEN k.name_uz WHEN 'ru' THEN k.name_ru ELSE k.name_en END`, link: `'/study?country=' || k.code`, once: `k.code || ':' || u.id || ':' || w.created_at`,
      from: `country_watch w JOIN countries k ON k.code = w.country AND k.state = 'open' JOIN users u ON u.id = w.user_id AND u.active = 1
        WHERE w.country = ? AND EXISTS (SELECT 1 FROM institutions i WHERE i.country = k.code AND i.active = 1)`,
    },
    code,
  ),
  stmt(db, 'DELETE FROM country_watch WHERE country = ?1 AND EXISTS (SELECT 1 FROM institutions WHERE country = ?1 AND active = 1)', code),
];
