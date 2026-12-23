// What a student takes along: everything of theirs, opened, and nothing that is only for our staff.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { addDays, tashkentToday } from '../src/shared/dates';
import type { Export } from '../src/shared/types';
import { addUniversity, env, many, one, pdf, person, startDb, stopDb, upload, type Client } from './helpers';
import { program, student, sure } from './sample';

beforeAll(() => startDb(), 60_000);
afterAll(stopDb);

const today = tashkentToday();
const sql = (q: string, ...p: (string | number | null)[]) => env.DB.prepare(q).bind(...p).run();
async function does(c: Client, method: string, path: string, body?: unknown) {
  const r = await c(method, path, body);
  if (r.status !== 200) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}

it('is all that we have of them, with what was sent as it was sent', async () => {
  const staff = await person({ email: 'xodim@example.com', name: 'Jasur', role: 'staff' });
  const her = await person({ email: 'malika@example.com', name: 'Malika Karimova', manager: staff.id });
  const term = addDays(today, 200).slice(0, 7);
  const starts = [{ term, open: addDays(today, -10), close: addDays(today, 60), result: addDays(today, 90), sure: true, proof: sure(0, today) }];
  const uni = await addUniversity({ slug: 'seoul', name: 'Seoul Sample', programs: [program({ intakes: starts, docs: [], routes: [] })] });

  await does(her.c, 'PATCH', '/profile', student());
  await does(her.c, 'PUT', `/favorites/${uni}`);
  await does(her.c, 'PUT', '/catalog/notify/JP');
  await does(her.c, 'POST', '/requests', { name: 'Hanyang', country: 'KR', note: 'Is there design?' });
  await does(staff.c, 'POST', `/staff/requests/${(await one('SELECT id FROM requests')).id}`, { status: 'declined', answer: 'Not this year' });
  await does(her.c, 'POST', '/catalog/reports', { university: 'seoul', program: 'bachelor-en', part: 'price', text: 'It is dearer' });
  await does(staff.c, 'POST', `/data/reports/${(await one('SELECT id FROM reports')).id}`, { state: 'right', answer: 'It is right' });
  const scan = async (type: string, name: string, more = {}) => (await does(her.c, 'POST', '/documents', upload({ type, file: pdf(300, name), ...more }))).id as number;
  const first = await scan('passport', 'first.pdf');
  for (const type of ['photo', 'school_diploma', 'school_transcript']) await scan(type, `${type}.pdf`);
  const id = (await does(her.c, 'POST', '/applications', { university_id: uni, program_code: 'bachelor-en' })).id as number;
  await does(her.c, 'PATCH', `/applications/${id}`, { student_note: 'Evening classes, please', major: 'Design' });
  await does(her.c, 'POST', `/applications/${id}/submit`);
  await does(her.c, 'POST', '/messages', { body: 'Good morning', application_id: id });
  await does(staff.c, 'POST', '/messages', { student_id: her.id, body: 'How can we help?' });
  // The paper that went out stays with the application, whatever she brings later.
  const second = await scan('passport', 'second.pdf', { replaces: String(first) });
  await does(her.c, 'PATCH', '/profile', { person: { ...student().person, address: 'Samarqand, Registon 1' } });
  await does(staff.c, 'POST', `/applications/${id}/notes`, { note: 'We are on it', public: true });
  await does(staff.c, 'POST', `/applications/${id}/notes`, { note: 'Only between us' });
  await does(staff.c, 'POST', `/applications/${id}/letters`, upload({ from: 'Office', subject: 'Received', body: 'We have your papers', file: pdf(300, 'receipt.pdf') }));
  // The university answers her and not us: she writes it down herself.
  await does(her.c, 'POST', `/applications/${id}/mark`, { from: 'submitted', to: 'sent', number: 'A-77' });
  await does(her.c, 'POST', `/applications/${id}/mark`, { from: 'sent', to: 'fix', note: 'A newer photo' });
  await sql(`INSERT INTO push_subs (endpoint, user_id) VALUES ('https://push.example/1', ?)`, her.id);

  const { status, body } = await her.c('GET', '/auth/export');
  expect(status).toBe(200);
  const all = body as Export;
  expect(all).toMatchObject({
    account: { email: 'malika@example.com', name: 'Malika Karimova', lang: expect.any(String), created_at: expect.any(String), consent_at: expect.any(String) },
    profile: { person: { surname: 'KARIMOVA', passport_no: 'FA1234567', address: 'Samarqand, Registon 1' }, family: { father_name: 'KARIMOV ALISHER' }, school: { grade: 4.5 }, certs: [{ test: 'ielts' }] },
    documents: [{ id: first, type: 'passport', name: 'first.pdf', replaced_by: second }, { type: 'photo' }, { type: 'school_diploma' }, { type: 'school_transcript' }, { id: second, type: 'passport', name: 'second.pdf', replaced_by: null }],
    applications: [{
      id, university: 'Seoul Sample', program: 'bachelor-en', term, major: 'Design', status: 'fix', student_note: 'Evening classes, please', sender: 'student', app_number: 'A-77', sent_at: expect.any(String),
      sent: { at: expect.any(String), profile: { person: { address: 'Tashkent, Chilonzor 5' } } },
    }],
    letters: [{ application_id: id, from: 'Office', subject: 'Received', body: 'We have your papers', files: [{ name: 'receipt.pdf' }] }],
    messages: [{ author: 'Malika Karimova', body: 'Good morning', application_id: id }, { author: 'Jasur', body: 'How can we help?', application_id: null }],
    saved: [{ university: 'Seoul Sample' }],
    watched: [{ country: 'JP' }],
    requests: [{ name: 'Hanyang', country: 'KR', note: 'Is there design?', status: 'declined', answer: 'Not this year' }],
    reports: [{ university: 'Seoul Sample', program: 'bachelor-en', part: 'price', text: 'It is dearer', state: 'right', answer: 'It is right' }],
    devices: [{ endpoint: 'https://push.example/1' }],
  });
  expect(all.applications[0].steps).toMatchObject([{ status: 'submitted' }, { kind: 'edit', doc: 'passport' }, { note: 'We are on it' }, { note: 'Received' }, { status: 'sent' }, { status: 'fix', note: 'A newer photo' }]);
  expect(all.applications[0].papers.filter((x) => x.key.startsWith('passport'))).toEqual([
    { document_id: first, key: 'passport:main', added_at: expect.any(String), replaced_at: expect.any(String) },
    { document_id: second, key: 'passport:main', added_at: expect.any(String), replaced_at: null },
  ]);
  expect(all.notifications.map((x) => `${x.title} ${x.text}`).join()).toContain('We are on it');
  expect(JSON.stringify(all)).not.toContain('Only between us');
  // Every file in it can be fetched, and nobody else gets one.
  const other = await person({ email: 'other@example.com', name: 'Other' });
  for (const path of [...all.documents.map((d) => `/documents/${d.id}/file`), ...all.letters.flatMap((l) => l.files.map((f) => `/letters/${l.id}/files/${f.id}`))]) {
    expect((await her.c.raw('GET', path)).status, path).toBe(200);
    expect((await other.c.raw('GET', path)).status, path).toBe(404);
  }
  expect((await other.c('GET', '/auth/export')).body).toMatchObject({ account: { name: 'Other' }, documents: [], applications: [], letters: [], messages: [], requests: [], reports: [] });
});

it('a new table that knows a person has to be told to them, or say here why not', async () => {
  const told = ['application_docs', 'applications', 'country_watch', 'documents', 'events', 'favorites', 'file_parts', 'files', 'letter_files', 'letters', 'messages', 'notifications', 'profiles', 'push_subs', 'reports', 'requests'];
  // Keys of open doors; and what our staff did, which the privacy page tells of.
  const kept = ['access_log', 'one_time', 'sessions', 'verification_log'];
  const know = await many(`SELECT DISTINCT m.name FROM sqlite_master m, pragma_foreign_key_list(m.name) f WHERE m.type = 'table'
    AND (f."table" = 'users' AND f."from" IN ('user_id', 'student_id') OR f."table" IN ('applications', 'documents', 'files', 'letters')) ORDER BY m.name`);
  expect(know.map((t) => t.name)).toEqual([...told, ...kept].sort());
});

it('is not read in a loop: whoever writes much makes it large', async () => {
  const { c } = await person({ email: 'loop@example.com' });
  for (let n = 0; n < 10; n++) expect((await c('GET', '/auth/export')).status).toBe(200);
  expect(await c('GET', '/auth/export')).toEqual({ status: 429, body: { error: 'too_many' } });
});
