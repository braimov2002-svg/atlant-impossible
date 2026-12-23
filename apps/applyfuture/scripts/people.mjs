// Invented people and their papers, for the demo (demo.mjs) and the browser tests (test/browser).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isOpen } from '../src/shared/rounds.ts';
import { senderOf } from '../src/shared/status.ts';
import { LEFT_SCHOOL, moved } from './calendar.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

/** A real one-page PDF that says what it is. */
export function pdf(title, name) {
  const esc = (s) => s.replace(/[^\x20-\x7e]/g, '').replace(/[()\\]/g, '\\$&');
  const text = `BT /F1 22 Tf 60 760 Td (${esc(title)}) Tj /F1 13 Tf 0 -36 Td (${esc(name)}) Tj 0 -22 Td (Namuna hujjat, haqiqiy emas) Tj ET 60 700 475 2 re f`;
  const parts = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const at = parts.map((p, i) => {
    const pos = out.length;
    out += `${i + 1} 0 obj\n${p}\nendobj\n`;
    return pos;
  });
  const xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new File([out], `${title.toLowerCase().replace(/\W+/g, '-')}.pdf`, { type: 'application/pdf' });
}
export const photo = () => new File([readFileSync(`${root}public/icon-512.png`)], 'rasm.png', { type: 'image/png' });

/** A filled-in profile; `over` changes whole sections. */
export const profileOf = (surname, given, over = {}) => ({
  person: {
    surname, given, native_name: '', birth_date: '2008-04-12', gender: 'f', birth_place: 'TASHKENT', passport_no: 'FA1234567', passport_issued: '2024-02-01', passport_expires: '2034-01-31',
    phone: '+998901234567', telegram: 'namuna', region: 'Toshkent shahri', address: 'Tashkent, Chilonzor 5, 12',
  },
  family: { father_name: `${surname.replace(/A$/, '')} ALISHER`, father_job: 'Muhandis', mother_name: `${surname} NODIRA`, mother_job: "O'qituvchi", father_phone: '+998901234568', mother_phone: '', sponsor: 'parents' },
  school: { kind: 'school', name: 'School No. 17', city: 'Tashkent', end_year: LEFT_SCHOOL, years: 11, finished: true, grade: 4.6, scale: '5' },
  certs: [{ test: 'ielts', score: 6.5, date: moved('2026-10-10'), number: '26UZ001234' }],
  goals: { level: 'bachelor', countries: ['KR'], fields: ['it', 'business'], teach: ['en'], budget: 6000, term: '' },
  extra: { citizenship: 'UZ', parents: 'same' },
  ...over,
});

/**
 * Hands in one paper as the app does it (client/files.ts): the file goes ahead, here in one piece,
 * and the form carries its number. `who` is somebody's `(method, path, body, headers) => answer`.
 */
export const sends = async (who, { file, ...fields }) => {
  const { id } = await who('POST', '/files', Buffer.from(await file.arrayBuffer()), { 'x-name': encodeURIComponent(file.name), 'x-size': String(file.size) });
  return who('POST', '/documents', { ...fields, file: id });
};
/** Puts in every document the application still lacks. */
export async function hands(who, id, name) {
  const { items } = await who('GET', `/applications/${id}`);
  for (const i of items) {
    if (i.staff || i.later || !i.required || !['missing', 'expired'].includes(i.state)) continue;
    await sends(who, { type: i.type, part: i.part, ...(i.langs ? { lang: i.langs[0] } : {}), file: i.type === 'photo' ? photo() : pdf(`${i.type.replaceAll('_', ' ')}${i.part === 'main' ? '' : ` (${i.part})`}`, name) });
  }
}
/** Open programmes of this level, one of each university first, Korean ones before the others. `by`: only where this one submits the application, 'student' or 'us'. */
export function openPlaces(universities, level = 'bachelor', by = '') {
  const today = new Date().toISOString().slice(0, 10);
  const open = (p) => p.intakes.some((n) => isOpen(n, today));
  return universities
    .filter((u) => !by || senderOf(u.submit) === by)
    .flatMap((u) => u.programs.filter((p) => p.level === level && open(p)).map((p, n) => ({ n, university_id: u.id, slug: u.slug, name: u.name, program_code: p.code, country: u.country })))
    .sort((a, b) => a.n - b.n || (a.country === 'KR' ? 0 : 1) - (b.country === 'KR' ? 0 : 1));
}
