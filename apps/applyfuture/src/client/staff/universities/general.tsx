// What a university is: its names, its place, a few plain facts about it.
import { FLAGS, type University } from '../../../shared/catalog';
import { COUNTRIES, type Country } from '../../../shared/names';
import { findUniversities } from '../../../shared/search';
import { useFmt, useT } from '../../context';
import { places } from '../../i18n/places';
import { unis } from '../../i18n/universities';
import { Link } from '../../router';
import { Choice, Tick } from '../../ui/kit';
import { slugOf, useDraft } from './draft';
import { At, Line, Names, Num, One, Pick, Words } from './fields';
import { useUniversities } from './list';

export function General() {
  const t = useT(unis);
  const w = useT(places);
  const f = useFmt();
  const { u, fresh, set } = useDraft();
  const put = (x: Partial<University>) => set((d) => ({ ...d, ...x }));
  // The address follows the name until somebody writes their own.
  const rename = (name: string) => put({ name, ...(fresh && u.slug === slugOf(u.name) && { slug: slugOf(name) }) });
  const list = useUniversities(fresh).data?.universities;
  const near = fresh && list && slugOf(u.name).length > 2 ? findUniversities(u.name, list.map((x) => ({ ...x, aliases: [] }))).slice(0, 3) : [];
  const flags = u.flags ?? [];
  const korea = u.country === 'KR' || flags.some((x) => x !== 'women_only');
  return (
    <div className="stack g24">
      <div className="cols">
        <Line path="name" label={t('l_name')} hint={t('h_name')} value={u.name} onChange={rename} maxLength={120} lang="en" />
        <Line path="name_local" label={t('l_local')} hint={t('h_local')} optional value={u.name_local} onChange={(name_local) => put({ name_local })} maxLength={120} />
        {near.length > 0 && (
          <p className="whole un-near" role="status">
            {t('near')} {near.map((x, i) => <span key={x.id}>{i > 0 && ', '}<Link className="link" to={`/staff/catalog/${x.id}`}>{x.name}</Link>{!x.active && ` (${t('hidden').toLowerCase()})`}</span>)}
          </p>
        )}
        <Pick path="country" label={w('country')} value={u.country} onChange={(c) => put({ country: c as Country })} options={(Object.keys(COUNTRIES) as Country[]).map((c) => ({ value: c, label: f.country(c) }))} />
        <Line path="city" label={t('l_city')} hint={t('h_city')} value={u.city} onChange={(city) => put({ city })} maxLength={60} lang="en" />
        <Line path="website" label={w('site')} type="url" inputMode="url" placeholder="https://" value={u.website} onChange={(website) => put({ website })} />
        <Num path="qs_rank" whole optional label={t('l_rank')} hint={t('h_rank')} value={u.qs_rank} onChange={(qs_rank) => put({ qs_rank })} />
        <div className="whole">
          <One
            path="kind" label={t('l_kind')} value={u.kind} onChange={(kind) => put({ kind })}
            options={[{ value: 'public', label: w('kind_public') }, { value: 'private', label: w('kind_private') }, { value: '', label: t('must_none') }]}
          />
        </div>
        {fresh && <Line path="slug" label={t('l_slug')} hint={t('h_slug', { x: `/u/${u.slug || '…'}` })} value={u.slug} onChange={(s) => put({ slug: s.toLowerCase().replace(/\s+/g, '-') })} maxLength={60} />}
      </div>
      <Words path="about" label={t('l_about')} hint={t('h_about')} value={u.about} onChange={(about) => put({ about })} />
      <div className="cols">
        <Names path="aliases" flow label={t('l_aliases')} hint={t('h_aliases', { x: 'вусонг' })} value={u.aliases} onChange={(aliases) => put({ aliases })} />
        <div className="stack g20">
          {korea && (
            <At path="flags">
              {(error) => <Choice many label={t('l_flags')} hint={t('h_flags')} error={error} value={flags} onChange={(x) => put({ flags: x })} options={FLAGS.filter((x) => x !== 'women_only').map((x) => ({ value: x, label: t(`flag_${x}`) }))} />}
            </At>
          )}
          <Tick checked={flags.includes('women_only')} onChange={(on) => put({ flags: on ? [...flags, 'women_only'] : flags.filter((x) => x !== 'women_only') })}>{t('flag_women_only')}</Tick>
          <Tick checked={u.accept.high} onChange={(high) => put({ accept: { ...u.accept, high } })} hint={t('h_accept')}>{t('accept')}</Tick>
        </div>
      </div>
      {(u.accept.high || u.accept.note) && <Words path="accept.note" label={t('l_accept_note')} value={u.accept.note} onChange={(note) => put({ accept: { ...u.accept, note } })} />}
    </div>
  );
}
