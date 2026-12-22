// A draft file (catalog/FORMAT.md) before it comes in: what it holds, and what is wrong with it in words.
import {
  FACT_TABLES, isCountryDraft, PROGRAM_TABLES, readCountryDraft, readDraft, type CountryDraft, type Draft, type DraftFact, type FactRow, type FactTable,
} from '../../../../shared/facts';
import type { Text3 } from '../../../../shared/names';
import type { RowWords } from '../facts';

export type FileRead =
  | { kind: 'institution'; raw: unknown; draft: Draft; problems: string[] }
  | { kind: 'country'; raw: unknown; draft: CountryDraft; problems: string[] }
  | { kind: null; raw: null; draft: null; problems: string[] };

const nothing = (problem: string): FileRead => ({ kind: null, raw: null, draft: null, problems: [problem] });
export function readFile(text: string): FileRead {
  let raw: unknown;
  try {
    // Some editors put a mark before the first character.
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return nothing('file:json');
  }
  if (isCountryDraft(raw)) return { kind: 'country', raw, ...readCountryDraft(raw) };
  // Something else altogether: forty missing fields would not say that.
  if (typeof raw !== 'object' || !raw || !['slug', 'programs', 'accreditations'].some((k) => k in raw)) return nothing('file:invalid');
  return { kind: 'institution', raw, ...readDraft(raw) };
}

const factsOf = (x: FileRead): DraftFact[] =>
  !x.draft ? [] : x.kind === 'country' ? x.draft.rules : [...x.draft.accreditations, ...x.draft.programs.flatMap((p) => [p, ...PROGRAM_TABLES.flatMap((t) => p.facts[t])])];
/** How much there is to compare, how much of it the pages do not say, and when they were read. */
export function sizeOf(x: FileRead) {
  const facts = factsOf(x);
  const days = Object.values(x.draft?.sources ?? {}).map((s) => s.seen_at as string | null).filter((d): d is string => !!d).sort();
  return { facts: facts.length, unsaid: facts.filter((f) => f.row.said === false).length, from: days[0], to: days.at(-1) };
}

export interface Wrong {
  /** As the reader of files names it, for whoever writes the file. */
  code: string;
  /** Where in the file it is: "Hospitality management: Fee, row 2"; '' for what the institution itself says. */
  where: string;
  /** Which field of it; '' when it is about the whole file. */
  field: string;
  /** What to do about it. */
  text: string;
}
/** 'programs.0.tuition_fees.1.currency:required' → "Hospitality management: Fee, row 2", "Currency", "Choose the currency." */
export function wrongOf(code: string, read: FileRead, w: RowWords): Wrong {
  const { t, f } = w;
  const say = (where: string, field: string, text: string): Wrong => ({ code, where, field, text });
  const [path, what] = [code.slice(0, code.lastIndexOf(':')), code.slice(code.lastIndexOf(':') + 1)];

  if (path === 'file') return say('', '', t(what === 'json' ? 'im_x_json' : what === 'too_long' ? 'im_x_too_long' : 'im_x_file'));
  if (path === 'country' && (what === 'unknown' || what === 'other')) return say('', t('countries'), t(what === 'unknown' ? 'im_x_no_country' : 'im_x_other_country'));
  if (path.startsWith('sources.')) {
    // Whoever writes the file chooses the names of its pages: there may be a dot in one.
    const at = path.lastIndexOf('.');
    const { label, text } = w.problem('sources', `${path.slice(at + 1)}:${what}`);
    return say(t('im_page', { x: path.slice('sources.'.length, at) }), label, text);
  }
  if (path.startsWith('list.')) {
    const { label, text } = w.problem('countries', `list_${path.slice('list.'.length)}:${what}`);
    return say('', label, text);
  }

  const isTable = (x: string | undefined): x is FactTable => FACT_TABLES.includes(x as FactTable);
  const steps = path.split('.');
  const program = steps[0] === 'programs' && steps.length > 1 && read.kind === 'institution' ? read.draft.programs[Number(steps[1])] : undefined;
  const name = steps[0] === 'programs' && steps.length > 1 ? f.text(program?.row.name as Text3 | null) || t('im_nth_program', { n: Number(steps[1]) + 1 }) : '';
  // What is left: [table], [table, row, field] or [field].
  const rest = name && isTable(steps[2]) ? steps.slice(2) : steps;
  const table = rest[0];
  if (!isTable(table)) {
    const { label, text } = w.problem('institutions', code, read.kind === 'institution' ? read.draft.institution : {});
    return say('', label, text);
  }
  if (rest.length === 1) return say(name, w.all(table), t(what === 'invalid' ? 'im_x_list' : table === 'language_routes' ? 'im_x_no_route' : 'im_x_none'));

  const n = Number(rest[1]);
  const k = rest.slice(2).join('.');
  const facts: DraftFact[] | undefined =
    table === 'programs' ? undefined : table === 'accreditations' ? (read.kind === 'institution' ? read.draft.accreditations : undefined) : table === 'country_visa_rules' ? (read.kind === 'country' ? read.draft.rules : undefined) : program?.facts[table];
  const fact = table === 'programs' ? program : facts?.[n];
  const row: FactRow = fact?.row ?? {};
  const where = table === 'programs' ? name : [name, t('im_nth', { x: t(table), n: n + 1 })].filter(Boolean).join(': ');
  if (k === 'source') return say(where, t('f_source'), what === 'unknown' ? t('im_x_source_unknown', { x: fact?.source ?? '' }) : t('im_x_source_required'));
  if (what === 'twice') return say(where, w.field(table, k), t('im_x_twice'));
  const { label, text } = w.problem(table, `${k}:${what}`, row);
  return say(where, label, text);
}
