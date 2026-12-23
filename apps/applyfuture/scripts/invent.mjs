// Everything the demo and the browser tests put into the catalog. All of it is made up and says DEMO:
// the four institutions of /demo, more of the same kind for long lists, and rules about visas.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DIR = fileURLToPath(new URL('../demo/', import.meta.url));
export const demoFiles = () => readdirSync(DIR).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(readFileSync(DIR + f, 'utf8')));

const MORE = {
  'demo-hangang': [['Baekdu', 'Seoul'], ['Namhae', 'Busan'], ['Sorak', 'Sokcho'], ['Geumgang', 'Daejeon'], ['Dongbaek', 'Gwangju'], ['Mujigae', 'Incheon'], ['Halla', 'Jeju'], ['Sejin', 'Suwon']],
  'demo-haedong': [['Cheongsol', 'Daegu'], ['Haneul', 'Cheonan'], ['Badam', 'Busan'], ['Garam', 'Jeonju']],
  'demo-lindental': [['Eichenfurt', 'Eichenfurt'], ['Rosenau', 'Rosenau'], ['Birkenbrück', 'Birkenbrück'], ['Ahornstadt', 'Ahornstadt']],
  'demo-valfiorita': [['Montesole', 'Montesole'], ['Portoluna', 'Portoluna'], ['Collechiaro', 'Collechiaro'], ['Rivabella', 'Rivabella']],
};
/** Partners, as Haedong is: they get the application from our team (`senderOf`), by e-mail. Everywhere else the student submits it. */
const PARTNERS = ['baekdu', 'eichenfurt', 'montesole'];
/** Twenty more, each a little cheaper or dearer, stricter or milder than the one it is made after. */
export function manyFiles() {
  const files = demoFiles();
  return Object.entries(MORE).flatMap(([slug, names]) => {
    const like = files.find((f) => f.slug === slug);
    const word = like.name.split(' ').find((w) => w !== 'DEMO' && slug.includes(w.toLowerCase()));
    return names.map(([name, city], n) => {
      const own = name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
      const text = JSON.stringify(like).replaceAll(word, name).replaceAll(slug, `demo-${own}`);
      const partner = PARTNERS.includes(own);
      const file = { ...JSON.parse(text), name_local: `DEMO ${name}`, city, kind: n % 3 ? 'private' : 'public', submit: partner ? 'cabinet' : 'portal', aliases: [] };
      if (n % 2) delete file.qs_rank, delete file.qs_url;
      else file.qs_rank = 300 + n * 90, file.qs_url = `https://demo-ranking.example/${own}`;
      for (const p of file.programs) {
        if (partner) p.method = 'email';
        for (const f of p.tuition_fees ?? []) if (f.kind === 'tuition') for (const k of ['amount_min', 'amount_max']) if (f[k]) f[k] = Math.round((f[k] * (70 + n * 11)) / 100 / 1000) * 1000;
        for (const r of p.language_routes ?? []) if (r.test === 'ielts' && r.min_total) r.min_total = Math.min(9, r.min_total + ((n % 3) - 1) * 0.5), delete r.sections;
      }
      return file;
    });
  });
}

const all = (d) => [...d.accreditations, ...d.programs.flatMap((p) => [p, ...p.facts])];
const refs = (list) => list.map(({ table, id, updated_at }) => ({ table, id, was: updated_at }));
/** Opens each official page of the drafts and confirms what is from it, as a moderator does it on the screen. `leave`: this one stays a draft. */
async function confirms(who, sources, facts, leave) {
  for (const s of sources) {
    const mine = facts.filter((f) => f.source_id === s.id && f.state === 'draft' && !leave(f));
    if (s.kind === 'other' || !mine.length) continue;
    await who('POST', `/data/sources/${s.id}/open`);
    for (let i = 0; i < mine.length; i += 50) {
      const { refused } = await who('POST', '/data/confirm', { facts: refs(mine.slice(i, i + 50)) });
      if (refused.length) throw new Error(`not confirmed: ${JSON.stringify(refused)}`);
    }
  }
}
/** Brings a draft file in, confirms it and shows it to students. `admin` is their `(method, path, body) => answer`. */
export async function enters(admin, file, { leave = () => false, publish = true } = {}) {
  const { id, problems } = await admin('POST', '/data/import', { file, by: 'ai' });
  if (problems.length) throw new Error(`${file.slug}: ${problems}`);
  const d = await admin('GET', `/data/institutions/${id}`);
  await confirms(admin, d.sources, all(d), leave);
  if (publish) await admin('POST', `/data/institutions/${id}/state`, { state: 'published' });
  return id;
}

const VISA = {
  KR: [
    { kind: 'funds', citizenship: 'UZ', levels: ['bachelor', 'master', 'phd'], amount: 20000000, currency: 'KRW', note: { en: 'Kept in a bank account for three months.', uz: 'Bank hisobida uch oy turishi kerak.', ru: 'Три месяца на счёте в банке.' } },
    { kind: 'language', levels: ['bachelor'], note: { en: 'TOPIK 3 or IELTS 5.5, even where the university itself asks for none.', uz: 'TOPIK 3 yoki IELTS 5.5: universitetning o‘zi so‘ramasa ham.', ru: 'TOPIK 3 или IELTS 5.5, даже если сам университет не требует.' } },
  ],
  DE: [{ kind: 'funds', levels: [], amount: 12000, currency: 'EUR', note: { en: 'A year of living costs in a blocked account.', uz: 'Bir yillik yashash xarajati bloklangan hisobda.', ru: 'Расходы на год на заблокированном счёте.' } }],
};
/** Opens the countries of the demo and enters their invented visa rules. */
export async function opens(admin, codes = ['KR', 'DE', 'IT']) {
  for (const code of codes) {
    const { country } = await admin('GET', `/data/countries/${code}`);
    await admin('PATCH', `/data/countries/${code}`, { was: country.updated_at, state: 'open', list_name: 'DEMO register of recognised institutions', list_url: `https://demo-register.example/${code.toLowerCase()}`, list_count: 40 });
    if (!VISA[code]) continue;
    const { id: source_id } = await admin('POST', '/data/sources', { country: code, url: `https://demo-visa.example/${code.toLowerCase()}`, title: 'DEMO visa rules', kind: 'official', language: 'en' });
    for (const row of VISA[code]) await admin('POST', '/data/facts/country_visa_rules', { parent: code, source_id, row });
    const d = await admin('GET', `/data/countries/${code}`);
    await confirms(admin, d.sources, d.visa, () => false);
  }
}
