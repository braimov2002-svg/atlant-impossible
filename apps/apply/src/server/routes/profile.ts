// What students tell about themselves. The screens save by themselves while they type.
import { Hono } from 'hono';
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

/**
 * Undoes the batch when the profile is no longer the one that was read: `study` is NULL then,
 * which the table refuses. (updated_at cannot tell: two saves fit into one second.)
 */
const UNCHANGED = `INSERT INTO profiles (user_id, study)
  SELECT ?1, NULL WHERE (SELECT study FROM profiles WHERE user_id = ?1) IS NOT ?2 OR (SELECT private FROM profiles WHERE user_id = ?1) IS NOT ?3`;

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

/** Saves the sections that were sent, on top of whatever another save has left there meanwhile. */
export const saveProfile = (env: Bindings, who: { id: number; name: string; email: string }, sections: unknown): Promise<ProfileInfo> =>
  again(/NOT NULL constraint failed: profiles\.study/, async () => {
    const db = env.DB;
    // Read before the profile itself: then nothing can slip in unnoticed.
    const seen = await first<{ study: string; private: string | null }>(db, 'SELECT study, private FROM profiles WHERE user_id = ?', who.id);
    const { profile: old, updated_at } = await readProfile(env, who.id);
    const profile = cleanProfile(sections, old);
    const changed = (Object.keys(profile) as (keyof Profile)[]).filter((k) => JSON.stringify(profile[k]) !== JSON.stringify(old[k]));
    if (!changed.length) return info(profile, updated_at);
    const name = nameFrom(profile.person) || who.name;
    const done = await db.batch<{ updated_at: string }>([
      stmt(db, UNCHANGED, who.id, seen?.study ?? null, seen?.private ?? null),
      await profileStmt(env, who.id, profile),
      ...(changed.includes('person')
        ? [stmt(db, 'UPDATE users SET name = ?1, find = ?2 WHERE id = ?3 AND (name != ?1 OR find != ?2)', name, findText(name, who.email, profile.person.phone), who.id)]
        : []),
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
