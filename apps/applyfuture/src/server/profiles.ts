// Reading and writing a profile: school, certificates and goals are kept readable
// (matching and lists need them), everything about the person and the family is sealed.
import { cleanProfile, completeness, emptyProfile, type Profile } from '../shared/profile';
import { all, first, parse, stmt, type Bindings } from './db';
import { openText, sealText } from './crypto';

interface Row {
  study: string;
  private: string | null;
  updated_at: string;
}
const about = (userId: number) => `profile:${userId}`;

export async function readProfile(env: Bindings, userId: number): Promise<{ profile: Profile; updated_at: string | null }> {
  const row = await first<Row>(env.DB, 'SELECT study, private, updated_at FROM profiles WHERE user_id = ?', userId);
  if (!row) return { profile: emptyProfile(), updated_at: null };
  const sealed = row.private ? parse<object>(await openText(env, row.private, about(userId)), {}) : {};
  return { profile: cleanProfile({ ...parse<object>(row.study, {}), ...sealed }), updated_at: row.updated_at };
}

/** Only school, university, certificates and goals: enough for matching, nothing is unsealed. */
export async function readStudies(db: D1Database, userIds: number[]): Promise<Map<number, Profile>> {
  const ids = [...new Set(userIds)];
  const out = new Map<number, Profile>(ids.map((id) => [id, emptyProfile()]));
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    for (const r of await all<{ user_id: number; study: string }>(db, `SELECT user_id, study FROM profiles WHERE user_id IN (${part.map(() => '?').join()})`, ...part)) {
      out.set(r.user_id, cleanProfile(parse<object>(r.study, {})));
    }
  }
  return out;
}

/** readyFrom() of shared/rounds.ts in SQL: the first month a student can begin, '' – any. It speaks of `s` (profiles); `level` is the programme's. */
export const readySql = (level: string) => {
  const of = (path: string) => `json_extract(s.study, '$.${path}')`;
  return `coalesce(CASE WHEN ${of('uni.finished')} = 1 OR (${level} = 'master' AND ${of('uni.degree')} = 'master') THEN NULL
                WHEN ${level} IN ('master', 'phd') THEN ${of('uni.end_year')}
                WHEN ${of('school.finished')} IS NOT 1 THEN ${of('school.end_year')} END || '-07', '')`;
};

export async function profileStmt(env: Bindings, userId: number, p: Profile) {
  const { person, family, ...study } = p;
  const empty = [...Object.values(person), ...Object.values(family)].every((v) => v === '');
  // Without the key this throws `storage_off`: personal details are never written readable.
  const sealed = empty ? null : await sealText(env, JSON.stringify({ person, family }), about(userId));
  return stmt(
    env.DB,
    `INSERT INTO profiles (user_id, study, private, percent) VALUES (?, ?, ?, ?)
     ON CONFLICT (user_id) DO UPDATE SET study = excluded.study, private = excluded.private, percent = excluded.percent, updated_at = datetime('now')`,
    userId, JSON.stringify(study), sealed, completeness(p).percent,
  );
}
