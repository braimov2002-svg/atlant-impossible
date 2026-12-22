// What students tell about themselves. The screens save by themselves while they type.
import { Hono } from 'hono';
import { certEnds } from '../../shared/rounds';
import { cleanProfile, completeness, profileProblems, type Profile } from '../../shared/profile';
import type { ProfileInfo } from '../../shared/types';
import { studentOnly } from '../auth';
import { bad, body, first, stmt, type Bindings, type Env } from '../db';
import { findText, nameFrom } from '../people';
import { profileStmt, readProfile } from '../profiles';

const app = new Hono<Env>();
app.use(studentOnly);

const info = (profile: Profile, updated_at: string | null): ProfileInfo => ({
  profile, ...completeness(profile), problems: profileProblems(profile), updated_at,
});

/** What a save builds on. No row: the account has been erased. */
const STATE = 'SELECT u.name, p.study, p.private FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = ?1 AND u.erased_at IS NULL';
/**
 * Undoes the batch when that is no longer what was read: `study` is NULL then, which the
 * table refuses. (updated_at cannot tell: two saves fit into one second.)
 */
const UNCHANGED = `INSERT INTO profiles (user_id, study)
  SELECT ?1, NULL WHERE NOT EXISTS (${STATE} AND u.name = ?2 AND p.study IS ?3 AND p.private IS ?4)`;

/** Does `work` again while another request was faster, so that its batch was refused with `lost`. */
export async function again<T>(lost: RegExp, work: () => Promise<T>): Promise<T> {
  for (let tries = 5; tries; tries--) {
    try {
      return await work();
    } catch (err) {
      if (!lost.test(String(err))) throw err;
    }
  }
  return bad('changed', 409);
}

/**
 * The passport and the certificates among the papers have their last day from here. A mistake put
 * right here is put right there too; another passport or exam is another paper.
 */
function lastDays(db: D1Database, id: number, old: Profile, now: Profile): D1PreparedStatement[] {
  const follow = (type: string, about: string, was: string | null, is: string | null) =>
    was === is ? [] : [stmt(db, `UPDATE documents SET expires_on = ? WHERE user_id = ? AND type = ? AND part = 'main' AND about = ? AND replaced_by IS NULL AND expires_on IS ?`, is, id, type, about, was)];
  const [a, b] = [old.person, now.person];
  return [
    ...(a.passport_no && a.passport_no !== b.passport_no ? [] : follow('passport', '', a.passport_expires || null, b.passport_expires || null)),
    ...now.certs.flatMap((c) => {
      const same = old.certs.filter((x) => x.test === c.test);
      return same.length === 1 && now.certs.filter((x) => x.test === c.test).length === 1 ? follow('language_cert', c.test, certEnds(same[0]), certEnds(c)) : [];
    }),
  ];
}

/** Saves the sections that were sent, on top of whatever another save has left there meanwhile. */
export const saveProfile = (env: Bindings, who: { id: number; email: string }, sections: unknown): Promise<ProfileInfo> =>
  again(/NOT NULL constraint failed: profiles\.study/, async () => {
    const db = env.DB;
    // Read before the profile itself: then nothing can slip in unnoticed.
    const seen = await first<{ name: string; study: string | null; private: string | null }>(db, STATE, who.id);
    if (!seen) return bad('not_found', 404);
    const { profile: old, updated_at } = await readProfile(env, who.id);
    const profile = cleanProfile(sections, old);
    const changed = (Object.keys(profile) as (keyof Profile)[]).filter((k) => JSON.stringify(profile[k]) !== JSON.stringify(old[k]));
    if (!changed.length) return info(profile, updated_at);
    const name = nameFrom(profile.person) || seen.name;
    const done = await db.batch<{ updated_at: string }>([
      stmt(db, UNCHANGED, who.id, seen.name, seen.study, seen.private),
      await profileStmt(env, who.id, profile),
      ...(changed.includes('person')
        ? [stmt(db, 'UPDATE users SET name = ?1, find = ?2 WHERE id = ?3 AND (name != ?1 OR find != ?2)', name, findText(name, who.email, profile.person.phone), who.id)]
        : []),
      ...lastDays(db, who.id, old, profile),
      stmt(db, 'SELECT updated_at FROM profiles WHERE user_id = ?', who.id),
    ]);
    return info(profile, done.at(-1)!.results[0].updated_at);
  });

app.get('/', async (c) => {
  const { profile, updated_at } = await readProfile(c.env, c.get('user').id);
  return c.json(info(profile, updated_at));
});

app.patch('/', async (c) => c.json(await saveProfile(c.env, c.get('user'), await body(c))));

export default app;
