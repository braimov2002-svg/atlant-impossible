import { Hono } from 'hono';
import { checkUniversity, type University } from '../../shared/catalog';
import { askFor, type Need } from '../../shared/checklist';
import { addWorkDays, tashkentToday } from '../../shared/dates';
import { aimFor, openIntakes } from '../../shared/match';
import { DOC_TYPES, type DocType } from '../../shared/names';
import { canMove, STATUSES, type Status } from '../../shared/status';
import { limit, logAccess, logStmt, needApplication } from '../access';
import { appDetail, appRows, briefOf, datesOf, dueDay, move, neededBy, programOf, setSql, useDocs, type Fields } from '../apps';
import { staffOnly, studentOnly } from '../auth';
import { openMaybe, sealText } from '../crypto';
import { bad, badWith, body, cut, day, first, idOf, link, longText, paramId, parse, stamp, stmt, text, type Body, type Ctx, type Env } from '../db';
import { deliver, noticeStmt, staffFor, type NewNotice } from '../notices';
import { readStudies } from '../profiles';
import { getSettings } from '../settings';

const app = new Hono<Env>();
const uniName = (a: { uni: string }) => parse<{ name: string }>(a.uni, { name: '' }).name;
const secretOf = (id: number) => `portal:${id}`;

app.get('/', studentOnly, async (c) => {
  const me = c.get('user');
  return c.json({ applications: await appRows(c.env, me, 'a.user_id = ?', [me.id]) });
});

app.get('/needed', studentOnly, async (c) => c.json({ needed: await neededBy(c.env, c.get('user')) }));

app.post('/', studentOnly, async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const b = await body(c);
  await limit(db, `apply:${me.id}`, 60, 60);
  const uid = idOf(b.university_id);
  const row = await first<{ data: string }>(db, 'SELECT data FROM universities WHERE id = ? AND active = 1', uid);
  const u = parse<University | null>(row?.data, null);
  const program = programOf(u, text(b.program_code, 60));
  if (!u || !program || checkUniversity(u).length) return bad('not_found', 404);

  const today = tashkentToday();
  const wanted = text(b.term, 7);
  const { rules } = await getSettings(db);
  if (wanted && !openIntakes(program, today, rules).some((i) => i.term === wanted)) bad('invalid:term');
  const studies = (await readStudies(db, [me.id])).get(me.id)!;
  const term = wanted || aimFor(program, studies, today, rules)?.term || '';
  const d = datesOf(program, term, rules);
  try {
    const res = await stmt(
      db,
      `INSERT INTO applications (user_id, university_id, program_code, term, major, uni, program, close_on, close_sure, send_by)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT count(*) FROM applications WHERE user_id = ? AND status = 'draft') < 40`,
      me.id, uid, program.code, term, text(b.major, 120), JSON.stringify(briefOf(uid, u)), JSON.stringify(program), d.close_on, d.close_sure ? 1 : 0, d.send_by, me.id,
    ).run();
    if (!res.meta.changes) bad('too_many_drafts', 409);
    return c.json({ id: res.meta.last_row_id });
  } catch (err) {
    if (!/UNIQUE constraint failed/.test(String(err))) throw err;
    const same = await first<{ id: number }>(
      db, `SELECT id FROM applications WHERE user_id = ? AND university_id = ? AND program_code = ? AND term = ? AND status NOT IN ('withdrawn', 'rejected', 'declined')`,
      me.id, uid, program.code, term,
    );
    return badWith('duplicate', 409, { id: same?.id });
  }
});

app.get('/:id', async (c) => {
  const a = await needApplication(c, paramId(c));
  return c.json((await appDetail(c.env, c.get('user'), a.id)).detail);
});

app.patch('/:id', studentOnly, async (c) => {
  const db = c.env.DB;
  const a = await needApplication(c, paramId(c));
  const b = await body(c);
  if (a.status !== 'draft' && a.status !== 'fix') bad('changed', 409);
  const set: Fields = {};
  if (b.student_note !== undefined) set.student_note = longText(b.student_note, 1000);
  if (b.major !== undefined) set.major = text(b.major, 120);
  if (b.term !== undefined && b.term !== a.term) {
    if (a.status !== 'draft') bad('changed', 409);
    const { detail } = await appDetail(c.env, c.get('user'), a.id);
    const term = text(b.term, 7);
    if (!detail.intakes.some((i) => i.term === term)) bad('invalid:term');
    const d = datesOf(detail.full_program, term, (await getSettings(db)).rules);
    Object.assign(set, { term, close_on: d.close_on, close_sure: d.close_sure ? 1 : 0, send_by: d.send_by });
  }
  if (Object.keys(set).length) {
    try {
      await stmt(db, `UPDATE applications SET ${setSql(set)}, updated_at = datetime('now') WHERE id = ? AND status = ?`, ...Object.values(set), a.id, a.status).run();
    } catch (err) {
      if (/UNIQUE constraint failed/.test(String(err))) bad('duplicate', 409);
      throw err;
    }
  }
  return c.json({ ok: true });
});

app.delete('/:id', studentOnly, async (c) => {
  const a = await needApplication(c, paramId(c));
  const res = await stmt(c.env.DB, `DELETE FROM applications WHERE id = ? AND status = 'draft'`, a.id).run();
  if (!res.meta.changes) bad('changed', 409);
  return c.json({ ok: true });
});

/** «Yuborish»: everything is checked again here, whatever the screen showed. */
app.post('/:id/submit', studentOnly, async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const a = await needApplication(c, paramId(c));
  if (a.status !== 'draft' && a.status !== 'fix') bad('changed', 409);
  const { detail, needs, profile } = await appDetail(c.env, me, a.id);
  if (detail.blocks.length) badWith('blocked', 409, { blocks: detail.blocks, missing: detail.missing });

  const today = tashkentToday();
  const { rules } = await getSettings(db);
  // Something the university itself asked for need not be checked from the beginning.
  const to: Status = a.sent_at ? 'preparing' : 'submitted';
  const open = a.sent_at ? null : detail.close_on;
  const manager = await first<{ manager_id: number | null }>(db, 'SELECT manager_id FROM users WHERE id = ?', me.id);
  const keeper = a.staff_id ?? manager?.manager_id ?? null;
  const set: Fields = {
    uni: JSON.stringify(detail.university),
    program: JSON.stringify(detail.full_program),
    needs: JSON.stringify(needs),
    snapshot: await sealText(c.env, JSON.stringify({ at: stamp(), profile }), `snapshot:${a.id}`),
    close_on: detail.close_on,
    close_sure: detail.close_sure ? 1 : 0,
    send_by: detail.send_by,
    expected_on: detail.expected_on,
    check_due: dueDay(rules.check_days, open, today),
    send_due: a.sent_at ? dueDay(rules.portal_days, null, today) : minDay(addWorkDays(dueDay(rules.check_days, open, today), rules.portal_days), open),
    submitted_at: stamp(),
    staff_id: keeper,
  };
  const student = { uni: detail.university.name, student: me.name };
  const notices: NewNotice[] = [
    ...(await staffFor(db, me.id, keeper)).map((id): NewNotice => ({ to: id, kind: a.status === 'fix' ? 'fixed' : 'new_application', params: student, link: `/staff/queue/${a.id}` })),
    { to: me.id, kind: 'status', params: { uni: student.uni, status: to }, link: `/apps/${a.id}` },
  ];
  await move(c, a, to, { set, more: useDocs(db, a.id, detail.items), notices });
  return c.json({ ok: true, status: to });
});
const minDay = (d: string, close: string | null) => (close && close < d ? close : d);

/** The student changes their mind about an application already with us or the university. */
app.post('/:id/withdraw', studentOnly, async (c) => {
  const me = c.get('user');
  const a = await needApplication(c, paramId(c));
  if (!canMove(a.status, 'withdrawn')) bad('changed', 409);
  const b = (await c.req.json().catch(() => ({}))) as Body;
  const notices = (await staffFor(c.env.DB, me.id, a.staff_id)).map(
    (to): NewNotice => ({ to, kind: 'student_step', params: { uni: uniName(a), status: 'withdrawn', student: me.name }, link: `/staff/queue/${a.id}` }),
  );
  await move(c, a, 'withdrawn', { note: longText(b?.note, 1000), notices });
  return c.json({ ok: true });
});

app.post('/:id/offer', studentOnly, async (c) => {
  const me = c.get('user');
  const a = await needApplication(c, paramId(c));
  const b = await body(c);
  if (typeof b.accept !== 'boolean') bad('required:accept');
  if (a.status !== 'accepted') bad('changed', 409);
  const to: Status = b.accept ? 'enrolled' : 'declined';
  const notices = (await staffFor(c.env.DB, me.id, a.staff_id)).map(
    (id): NewNotice => ({ to: id, kind: 'student_step', params: { uni: uniName(a), status: to, student: me.name }, link: `/staff/queue/${a.id}` }),
  );
  await move(c, a, to, { notices });
  return c.json({ ok: true });
});

/** The password of the university's portal: opened only on request, and staff looks are logged. */
app.get('/:id/portal', async (c) => {
  const me = c.get('user');
  const a = await needApplication(c, paramId(c));
  // With it the application at the university itself can be changed.
  if (me.role === 'staff' && a.staff_id !== me.id) bad('take_first', 403);
  const password = await openMaybe(c.env, a.portal_secret, secretOf(a.id));
  if (password) await logAccess(c, 'portal_password', { student: a.user_id, ref: String(a.id) });
  return c.json({ url: a.portal_url, login: a.portal_login, number: a.app_number, password });
});

// --- our staff -----------------------------------------------------------

function moment(v: unknown, field: string): string | null {
  const s = text(v, 40);
  if (!s) return null;
  const t = Date.parse(s.includes('T') ? s : `${s.replace(' ', 'T')}Z`);
  return Number.isNaN(t) ? bad(`invalid:${field}`) : stamp(new Date(t));
}

/** The facts staff write down; only the ones that were sent. */
async function factsOf(c: Ctx, id: number, b: Body): Promise<Fields> {
  const set: Fields = {};
  if (b.number !== undefined) set.app_number = text(b.number, 80);
  if (b.portal_url !== undefined) set.portal_url = link(b.portal_url, 'portal_url');
  if (b.portal_login !== undefined) set.portal_login = text(b.portal_login, 120);
  if (b.portal_password !== undefined) {
    const s = typeof b.portal_password === 'string' ? b.portal_password.slice(0, 200) : '';
    set.portal_secret = s ? await sealText(c.env, s, secretOf(id)) : null;
  }
  if (b.courier !== undefined) set.courier = text(b.courier, 60);
  if (b.tracking !== undefined) set.tracking = text(b.tracking, 80);
  if (b.expected_on !== undefined) set.expected_on = day(b.expected_on, 'expected_on');
  if (b.offer_until !== undefined) set.offer_until = day(b.offer_until, 'offer_until');
  if (b.interview_at !== undefined) set.interview_at = moment(b.interview_at, 'interview_at');
  if (b.interview_place !== undefined) set.interview_place = text(b.interview_place, 300);
  return set;
}

const asksOf = (v: unknown): { type: DocType; note?: string }[] =>
  (Array.isArray(v) ? v : []).slice(0, 10).map((x) => {
    const type = (x as Body)?.type;
    if (typeof type !== 'string' || !Object.hasOwn(DOC_TYPES, type) || DOC_TYPES[type as DocType].by === 'staff') bad('invalid:ask');
    return { type: type as DocType, note: text((x as Body).note, 300) };
  });

app.post('/:id/status', staffOnly, async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const a = await needApplication(c, paramId(c));
  const b = await body(c);
  const to = b.status as Status;
  if (typeof to !== 'string' || !Object.hasOwn(STATUSES, to) || to === 'draft') bad('invalid:status');
  // A draft is the student's own business; a second press or a colleague was faster.
  if (a.status === 'draft' || a.status === to) bad('changed', 409);
  const note = longText(b.note, 2000);
  const ask = to === 'fix' ? asksOf(b.ask) : [];
  const usual = canMove(a.status, to);
  if (!note && (!usual || to === 'rejected' || (to === 'fix' && !ask.length))) bad('required:note');

  const set = await factsOf(c, a.id, b);
  if (to === 'interview' && !(set.interview_at ?? a.interview_at)) bad('required:interview_at');
  const { rules } = await getSettings(db);
  if (to === 'submitted') set.check_due = dueDay(rules.check_days, a.sent_at ? null : a.close_on);
  if (to === 'preparing') set.send_due = dueDay(rules.portal_days, a.sent_at ? null : a.close_on);
  if (to === 'sent' && !a.sent_at) set.sent_at = stamp();
  if (to === 'accepted' || to === 'rejected' || to === 'waitlist') set.decided_at = stamp();
  if (ask.length) set.needs = JSON.stringify(askFor(parse<Need[]>(a.needs, []), ask));
  // Whoever works on it keeps it.
  if (!a.staff_id) set.staff_id = me.id;

  const open = b.public !== false;
  const at = to === 'interview' ? String(set.interview_at ?? a.interview_at) : undefined;
  await move(c, a, to, {
    set, note, public: open, unusual: !usual,
    more: [logStmt(c, 'status', { student: a.user_id, ref: `${a.id}: ${a.status} > ${to}` })],
    notices: [{ to: a.user_id, kind: 'status', params: { uni: uniName(a), status: to, ...(at ? { at } : {}), ...(open && note ? { note: cut(note, 600) } : {}) }, link: `/apps/${a.id}` }],
  });
  return c.json({ ok: true });
});

app.patch('/:id/work', staffOnly, async (c) => {
  const db = c.env.DB;
  const me = c.get('user');
  const a = await needApplication(c, paramId(c));
  const b = await body(c);
  if (a.status === 'draft') bad('changed', 409);
  const set = await factsOf(c, a.id, b);
  const notices: NewNotice[] = [];
  if (b.staff_id !== undefined) {
    const to = b.staff_id === null ? null : Number(b.staff_id);
    if (to !== null && !(await first(db, `SELECT 1 FROM users WHERE id = ? AND active = 1 AND role IN ('staff', 'admin')`, Number.isInteger(to) ? to : 0))) bad('invalid:staff_id');
    set.staff_id = to;
    if (to && to !== me.id && to !== a.staff_id) {
      const student = await first<{ name: string }>(db, 'SELECT name FROM users WHERE id = ?', a.user_id);
      notices.push({ to, kind: 'new_application', params: { uni: uniName(a), student: student?.name }, link: `/staff/queue/${a.id}` });
    }
  }
  const changed = (Object.keys(set) as (keyof Fields)[]).filter((k) => k === 'portal_secret' || set[k] !== a[k]);
  if (!changed.length) return c.json({ ok: true });
  // A new time for an interview already announced must not be missed.
  if (a.status === 'interview' && set.interview_at && set.interview_at !== a.interview_at) {
    notices.push({ to: a.user_id, kind: 'interview', params: { uni: uniName(a), at: String(set.interview_at), place: String(set.interview_place ?? a.interview_place) }, link: `/apps/${a.id}` });
  }
  await db.batch([
    stmt(db, `UPDATE applications SET ${setSql(set)}, updated_at = datetime('now') WHERE id = ?`, ...Object.values(set), a.id),
    stmt(db, `INSERT INTO events (application_id, user_id, kind, note, public) VALUES (?, ?, 'edit', ?, 0)`, a.id, me.id, changed.join()),
    ...(changed.includes('staff_id') ? [logStmt(c, 'take', { student: a.user_id, ref: String(a.id) })] : []),
    ...notices.map((n) => noticeStmt(db, n)),
  ]);
  if (notices.length) await deliver(c, notices.map((n) => n.to));
  return c.json({ ok: true });
});

app.post('/:id/notes', staffOnly, async (c) => {
  const db = c.env.DB;
  const a = await needApplication(c, paramId(c));
  const b = await body(c);
  const note = longText(b.note, 2000);
  if (!note) bad('required:note');
  // Private unless said otherwise: a slip should stay inside.
  const open = b.public === true;
  const told: NewNotice[] = open ? [{ to: a.user_id, kind: 'note', params: { uni: uniName(a), note: cut(note, 600) }, link: `/apps/${a.id}` }] : [];
  await db.batch([
    stmt(db, `INSERT INTO events (application_id, user_id, kind, note, public) VALUES (?, ?, 'note', ?, ?)`, a.id, c.get('user').id, note, open ? 1 : 0),
    stmt(db, `UPDATE applications SET updated_at = datetime('now') WHERE id = ?`, a.id),
    ...told.map((n) => noticeStmt(db, n)),
  ]);
  if (told.length) await deliver(c, [a.user_id]);
  return c.json({ ok: true });
});

export default app;
