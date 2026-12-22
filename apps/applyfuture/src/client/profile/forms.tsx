// The questions of four of the five parts; certificates have their own file.
import { useState, type ReactNode } from 'react';
import type { Program } from '../../shared/catalog';
import { addDays, tashkentToday } from '../../shared/dates';
import { COUNTRIES, FIELDS, isUpper, LEVELS, TEACH_LANGS, type Country, type Field, type Level, type TeachLang } from '../../shared/names';
import type { Family, Goals as Wishes } from '../../shared/profile';
import { useFmt, useT } from '../context';
import { fields } from '../i18n/fields';
import { places, profile } from '../i18n/profile';
import { useCatalog } from '../matches';
import { Link } from '../router';
import type { Section } from '../sections';
import { NumberField } from '../ui/fields';
import { confirm } from '../ui/float';
import { Btn, Choice, Flag, Fold, Icon, Select, Skeleton } from '../ui/kit';
import { BLANK_UNI, Day, Grade, Phone, Words, Year } from './ask';
import { Certs } from './certs';
import { tell, useDraft } from './draft';

export const FORMS: Record<Section, () => ReactNode> = { goals: Goals, study: Study, certs: Certs, person: PersonForm, family: FamilyForm };

/** Any number of answers: the likely ones and the chosen ones first, the rest behind one press. */
function Many<K extends string>({ at, label, hint, optional, likely, all, value, onChange, show, more, max = 99 }: {
  at?: string; label: string; hint?: ReactNode; optional?: boolean; likely: K[]; all: K[]; value: K[]; onChange: (v: K[]) => void; show: (k: K) => ReactNode; more: string; max?: number;
}) {
  const [open, setOpen] = useState(false);
  const rest = all.filter((k) => !likely.includes(k));
  const list = [...likely, ...(open ? rest : rest.filter((k) => value.includes(k)))];
  return (
    <div className="pf-whole" data-at={at}>
      <Choice many label={label} hint={hint} optional={optional} value={value} onChange={onChange} options={list.map((k) => ({ value: k, label: show(k), disabled: value.length >= max && !value.includes(k) }))} />
      {!open && list.length < all.length && <Btn kind="quiet" size="s" icon="plus" className="pf-more" onClick={() => setOpen(true)}>{more}</Btn>}
    </div>
  );
}
/** Those the catalog has, the most frequent first. */
function frequent<K extends string>(all: K[], found: readonly K[]) {
  const n = (k: K) => found.filter((x) => x === k).length;
  return all.filter((k) => found.includes(k)).sort((a, b) => n(b) - n(a));
}

function Goals() {
  const { p: { goals: g }, student } = useDraft();
  const { data, error } = useCatalog();
  const t = useT(profile);
  const f = useFmt();
  if (!data && !error) return <Skeleton lines={8} />;
  const say = (goals: Partial<Wishes>) => tell({ goals });
  const programs = data?.universities.flatMap((u) => u.programs) ?? [];
  const countries = Object.keys(COUNTRIES) as Country[];
  const here = countries.filter((c) => data?.universities.some((u) => u.country === c));
  const none = data ? g.countries.filter((c) => !here.includes(c)) : [];
  const branches = Object.keys(FIELDS) as Field[];
  const langs = Object.keys(TEACH_LANGS) as TeachLang[];
  const rate = data?.rates.UZS;
  const ask = !student && <Link className="link" to="/requests">{t('ask_uni')}</Link>;
  const bare = data && g.level && !programs.some((x) => x.level === g.level);
  return (
    <>
      <div className="pf-whole" data-at="goals.level">
        <Choice label={t('q_level')} hint={bare ? <>{t('none_here')}. {ask}</> : t('q_level_hint')} options={(Object.keys(LEVELS) as Level[]).map((value) => ({ value, label: f.level(value) }))} value={g.level} onChange={(level) => say({ level })} />
      </div>
      <Many
        at="goals.countries" label={t('q_countries')} likely={here} all={countries} more={t('more_countries')} value={g.countries} onChange={(v) => say({ countries: v })} show={(c) => <><Flag country={c} />{f.country(c)}</>}
        hint={none.length > 0 && <>{t('no_unis', { names: none.map(f.country).join(', ') })} {ask}</>}
      />
      <Many
        optional label={t('q_fields')} hint={t(g.fields.length >= 3 ? 'three_taken' : 'up_to_three')} max={3} more={t('more_fields')}
        likely={frequent(branches, programs.flatMap((x) => x.fields)).slice(0, 9)} all={branches} value={g.fields} onChange={(v) => say({ fields: v })} show={f.field}
      />
      <Many optional label={t('q_teach')} likely={frequent(langs, programs.flatMap((x) => x.teach))} all={langs} more={t('more_langs')} value={g.teach} onChange={(teach) => say({ teach })} show={(l) => f.teach(l).replace(/^./, (c) => c.toUpperCase())} />
      <div className="pf-whole pf-half">
        <NumberField
          whole optional unit="$" label={t('q_budget')} value={g.budget} onChange={(budget) => say({ budget })}
          hint={<>{t('budget_hint')}{g.budget && rate ? ` ${t('budget_uzs', { usd: f.num(g.budget), sum: f.num(Math.round((g.budget * rate) / 1e5) * 1e5), day: f.day(data!.rates_on) })}` : ''}</>}
        />
      </div>
      <div className="pf-whole pf-half">
        <Select optional label={t('q_term')} empty={t('any_term')} options={starts(programs, g).map((value) => ({ value, label: f.term(value) }))} value={g.term} onChange={(term) => say({ term })} />
      </div>
    </>
  );
}
/** The starts there are at the wanted level, and the one already chosen. */
function starts(programs: Program[], g: Wishes) {
  const at = programs.filter((x) => x.level === g.level);
  const month = tashkentToday().slice(0, 7);
  return [...new Set([...(at.length ? at : programs).flatMap((x) => x.intakes.map((i) => i.term)).filter((x) => x > month), ...(g.term ? [g.term] : [])])].sort();
}

function Finished({ part, label, hint }: { part: 'school' | 'uni'; label: string; hint?: string }) {
  const { p } = useDraft();
  const t = useT(profile);
  const v = p[part]?.finished ?? null;
  return (
    <div className="pf-whole">
      <Choice
        label={label} hint={hint} options={[{ value: 'yes', label: t('finished') }, { value: 'no', label: t('studying') }]}
        value={v === null ? '' : v ? 'yes' : 'no'} onChange={(x) => tell({ [part]: { finished: x === 'yes' } })}
      />
    </div>
  );
}
function Study() {
  const { p: { school, uni, goals } } = useDraft();
  const t = useT(profile);
  const name = useT(fields);
  const f = useFmt();
  const needed = isUpper(goals.level);
  const has = async (yes: boolean) => {
    if (yes) tell({ uni: BLANK_UNI });
    else if (JSON.stringify(uni) === JSON.stringify(BLANK_UNI) || (await confirm({ title: t('uni_drop'), yes: t('remove'), danger: true }))) tell({ uni: null });
  };
  const years = [...new Set([9, 10, 11, 12, 13, ...(school.years ? [school.years] : [])])].sort((a, b) => a - b);
  return (
    <>
      <Finished part="school" label={t('school_finished')} hint={t('school_finished_hint')} />
      <Words at="school.name" placeholder={t('school_eg')} />
      <Words at="school.city" optional placeholder={t('city_eg')} />
      <Year at="school.end_year" label={school.finished === false ? t('will_finish') : undefined} />
      <Select optional label={t('years')} hint={t('years_hint')} options={years.map((n) => ({ value: String(n), label: t('years_n', { n }) }))} value={String(school.years ?? '')} onChange={(v) => tell({ school: { years: v ? Number(v) : null } })} />
      <Grade part="school" />
      {needed ? (
        <div className="pf-whole pf-head stack g4"><h2 className="h2">{t('uni')}</h2><p className="muted">{t('uni_needed')}</p></div>
      ) : (
        <div className="pf-whole"><Choice label={t('uni_q')} options={[{ value: 'yes', label: t('yes') }, { value: 'no', label: t('no') }]} value={uni ? 'yes' : 'no'} onChange={(v) => void has(v === 'yes')} /></div>
      )}
      {(needed || uni) && (
        <>
          <Finished part="uni" label={t('uni_finished')} />
          <Words at="uni.name" optional={!needed} />
          <Words at="uni.major" optional />
          <div data-at="uni.degree">
            <Choice label={name('uni.degree')} optional={!needed} options={(['bachelor', 'master'] as const).map((value) => ({ value, label: f.level(value) }))} value={uni?.degree ?? ''} onChange={(degree) => tell({ uni: { degree } })} />
          </div>
          <Year at="uni.end_year" optional={!needed} label={uni?.finished === false ? t('will_finish') : undefined} />
          <Grade part="uni" optional={!needed} />
        </>
      )}
    </>
  );
}

function PersonForm() {
  const { p: { person: a }, student } = useDraft();
  const t = useT(profile);
  const place = useT(places);
  const name = useT(fields);
  const today = tashkentToday();
  const end = a.passport_expires;
  const late = end >= today && end < addDays(today, 365);
  const regions = [...Object.entries(places).map(([k, [uz]]) => ({ value: uz as string, label: place(k as keyof typeof places) })), { value: profile.abroad[0] as string, label: t('abroad') }];
  return (
    <>
      <h2 className="h2 pf-whole">{t('passport')}</h2>
      <Words latin at="person.surname" autoComplete="family-name" />
      <Words latin at="person.given" autoComplete="given-name" />
      <Day at="person.birth_date" autoComplete="bday" />
      <div data-at="person.gender"><Choice label={name('person.gender')} options={[{ value: 'm', label: t('male') }, { value: 'f', label: t('female') }]} value={a.gender} onChange={(gender) => tell({ person: { gender } })} /></div>
      <Words latin at="person.passport_no" placeholder="AA1234567" autoComplete="off" hint={t('passport_hint')} />
      <Day at="person.passport_expires" hint={late && <span className="pf-warn"><Icon name="warning/fill" size={18} />{t('passport_soon')}</span>} />
      <div className="pf-whole">
        <Fold title={t('extra')} open={!!(a.passport_issued || a.birth_place || a.native_name)}>
          <div className="pf-form">
            <Day optional at="person.passport_issued" />
            <Words optional at="person.birth_place" hint={t('birth_place_hint')} />
            <Words optional at="person.native_name" hint={t('native_hint')} />
          </div>
        </Fold>
      </div>
      <h2 className="h2 pf-whole pf-head">{t('contact')}</h2>
      <Phone at="person.phone" autoComplete="tel" placeholder="+998 90 123 45 67" hint={t('phone_hint')} />
      <Words optional at="person.telegram" placeholder="@" autoCapitalize="none" spellCheck={false} show={(v) => (v ? `@${v}` : '')} />
      <Select optional label={name('person.region')} options={regions.some((r) => r.value === a.region) || !a.region ? regions : [{ value: a.region, label: a.region }, ...regions]} value={a.region} onChange={(region) => tell({ person: { region } })} />
      <Words at="person.address" autoComplete="street-address" placeholder={t('address_eg')} hint={t('address_hint')} />
      {!student && <p className="pf-whole pf-text small muted">{t('private')} <Link className="link" to="/privacy">{t('private_more')}</Link></p>}
    </>
  );
}

function FamilyForm() {
  const { p: { family, goals }, student } = useDraft();
  const t = useT(profile);
  const korea = goals.countries.includes('KR');
  return (
    <>
      {(['father', 'mother'] as const).map((who) => (
        <div key={who} className="pf-one">
          <Words latin at={`family.${who}_name`} optional={!korea} hint={t('name_hint')} autoComplete="off" />
          <Words at={`family.${who}_job`} optional autoComplete="off" />
          <Phone at={`family.${who}_phone`} optional autoComplete="off" />
        </div>
      ))}
      <div className="pf-whole">
        <Choice
          optional label={t('q_sponsor')} options={(['parents', 'self', 'other'] as const).map((value) => ({ value, label: t(`sponsor_${value}`) }))} value={family.sponsor}
          onChange={(sponsor: Family['sponsor']) => tell({ family: { sponsor } })}
        />
      </div>
      {!student && <p className="pf-whole muted">{t('cannot')} <Link className="link" to="/messages">{t('write_us')}</Link></p>}
    </>
  );
}
