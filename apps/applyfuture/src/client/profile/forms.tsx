// The questions of the five parts. What the questionnaire asks too is asked here with the same pieces;
// what only an application needs – names, papers, addresses – stands here alone.
import type { ReactNode } from 'react';
import { addDays, tashkentToday } from '../../shared/dates';
import { isUpper } from '../../shared/names';
import type { Family } from '../../shared/profile';
import { ASK, Certificates, Education, Teach } from '../answers/questions';
import { useT } from '../context';
import { fields } from '../i18n/fields';
import { places, profile } from '../i18n/profile';
import { Link } from '../router';
import type { Section } from '../sections';
import { Choice, Fold, Icon, Select } from '../ui/kit';
import { Day, Grade, Phone, Words, Year } from './ask';
import { tell, useDraft } from './draft';

export const FORMS: Record<Section, () => ReactNode> = { goals: Goals, study: Study, certs: Languages, person: PersonForm, family: FamilyForm };

function Goals() {
  return <><ASK.level /><ASK.fields /><ASK.countries /><Teach /><ASK.term /><ASK.budget /><ASK.grant /><ASK.savings /></>;
}

function Study() {
  const { p: { school, uni, goals } } = useDraft();
  const t = useT(profile);
  const needed = isUpper(goals.level);
  const both = needed || !!uni;
  const years = [...new Set([9, 10, 11, 12, 13, ...(school.years ? [school.years] : [])])].sort((a, b) => a - b);
  return (
    <>
      <Education whole />
      {both && <h2 className="h2 pf-whole pf-head">{t('school')}</h2>}
      <Words at="school.name" placeholder={t('school_eg')} />
      <Words at="school.city" optional placeholder={t('city_eg')} />
      <Year at="school.end_year" label={!uni && school.finished === false ? t('will_finish') : undefined} />
      <Select optional label={t('years')} hint={t('years_hint')} options={years.map((n) => ({ value: String(n), label: t('years_n', { n }) }))} value={String(school.years ?? '')} onChange={(v) => tell({ school: { years: v ? Number(v) : null } })} />
      <Grade part="school" />
      {both && (
        <>
          <div className="pf-whole pf-head stack g4"><h2 className="h2">{t('uni')}</h2>{needed && <p className="muted">{t('uni_needed')}</p>}</div>
          <Words at="uni.name" optional={!needed} />
          <Words at="uni.major" optional />
          <Year at="uni.end_year" optional={!needed} label={uni?.finished === false ? t('will_finish') : undefined} />
          <Grade part="uni" optional={!needed} />
        </>
      )}
      <ASK.studied_in />
      <h2 className="h2 pf-whole pf-head">{t('besides')}</h2>
      <ASK.ready /><ASK.work /><ASK.gap />
    </>
  );
}

function Languages() {
  return <><Certificates whole /><ASK.levels /><ASK.interview /></>;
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
      <ASK.citizenship />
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
      <Select optional label={name('person.region')} autoComplete="address-level1" options={regions.some((r) => r.value === a.region) || !a.region ? regions : [{ value: a.region, label: a.region }, ...regions]} value={a.region} onChange={(region) => tell({ person: { region } })} />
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
      <ASK.parents />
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
