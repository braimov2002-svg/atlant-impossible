// A new institution: only what it cannot do without. The rest, its official pages and its facts are entered on its own page.
import { useRef } from 'react';
import { cleanInstitution, INSTITUTION_FIELDS } from '../../../../shared/facts';
import { findUniversities, fold } from '../../../../shared/search';
import type { DataCountry, DataPlace } from '../../../../shared/types';
import { api } from '../../../api';
import { useApp } from '../../../context';
import { useGet } from '../../../data';
import { go, Link } from '../../../router';
import { Sheet, toast } from '../../../ui/float';
import { Btn, Choice, ErrorLine, Input, Select } from '../../../ui/kit';
import { useWords } from '../facts';
import { settle } from './country-form';
import { useForm } from './form';

/** 'Università di Demo' → 'universita-di-demo' */
const slugOf = (name: string) => name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/[\s-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '');

export function PlaceSheet({ country = '', countries, wish = '', onClose }: {
  country?: string;
  /** Leaves the choice between these; without them it is for `country`. */
  countries?: DataCountry[];
  /** As a student has written it: the name begins with it, and the search goes on finding it that way. */
  wish?: string;
  onClose: () => void;
}) {
  const { t, f, field, option, problem } = useWords();
  const { lang } = useApp();
  const rowOf = (v: { aliases: string; name: string; slug: string }) => ({
    ...v, name: v.name.trim(), slug: v.slug.trim(),
    aliases: v.aliases.split(/[,;\n]/).map((s) => s.trim()).filter((s) => s && fold(s) !== fold(v.name)),
  });
  const { value, set, bad, busy, error, body, leave, send } = useForm(
    { country, name: wish, name_local: '', city: '', kind: '', type: 'university', website: '', aliases: wish, slug: slugOf(wish) },
    (v) => Object.fromEntries(cleanInstitution(rowOf(v)).problems.map((p) => [p.split(':')[0], p === 'slug:invalid' ? t('dl_x_slug') : problem('institutions', p).text])),
  );
  /** The address follows the name until somebody writes their own. */
  const free = useRef(true);
  const here = useGet<{ institutions: DataPlace[] }>(value.country ? `/data/institutions?country=${value.country}` : null).data?.institutions ?? [];
  const same = value.name.trim().length > 3 ? findUniversities(value.name, here).slice(0, 3) : [];
  const save = () =>
    send(async (tried) => {
      const { id } = await api<{ id: number }>('POST', '/data/institutions', { ...rowOf(value), tried });
      settle();
      onClose();
      toast(t('dl_place_added', { x: value.name.trim() }), { tone: 'ok' });
      await go(`/staff/data/u/${id}`, { force: true });
    });
  return (
    <Sheet title={t('dl_add_place')} onClose={() => leave(onClose)} foot={<Btn busy={busy} onClick={save}>{t('dl_add_place')}</Btn>}>
      <div className="stack g20" ref={body}>
        <p className="muted">{t('dl_place_starts')}</p>
        {countries && (
          <Select
            label={t('countries')} error={bad('country')} value={value.country} onChange={(c) => set({ country: c })} data-first={!country || undefined}
            options={countries.map((c) => ({ value: c.code, label: f.text(c.name) })).sort((a, b) => a.label.localeCompare(b.label, lang))}
          />
        )}
        <div className="stack g8">
          <Input
            label={field('institutions', 'name')} hint={t('dl_h_name')} error={bad('name')} maxLength={160} autoComplete="off" value={value.name} data-first={!!country || undefined}
            onChange={(name) => set({ name, ...(free.current && { slug: slugOf(name) }) })}
          />
          {same.length > 0 && (
            <div className="dl-same" role="status">
              <b className="small">{t('dl_same')}</b>
              <ul>{same.map((x) => <li key={x.id}><Link className="link" to={`/staff/data/u/${x.id}`}>{x.name}</Link>, {x.city}</li>)}</ul>
            </div>
          )}
        </div>
        <Input label={field('institutions', 'name_local')} optional error={bad('name_local')} maxLength={160} autoComplete="off" value={value.name_local} onChange={(name_local) => set({ name_local })} />
        <Input label={field('institutions', 'city')} error={bad('city')} maxLength={80} autoComplete="off" value={value.city} onChange={(city) => set({ city })} />
        <Select label={field('institutions', 'type')} error={bad('type')} empty={false} value={value.type} onChange={(type) => set({ type })} options={(INSTITUTION_FIELDS.type.of as readonly string[]).map((v) => ({ value: v, label: option('institutions', 'type', v) }))} />
        <Choice label={field('institutions', 'kind')} optional error={bad('kind')} value={value.kind} onChange={(kind) => set({ kind })} options={(INSTITUTION_FIELDS.kind.of as readonly string[]).map((v) => ({ value: v, label: option('institutions', 'kind', v) }))} />
        <Input label={field('institutions', 'website')} error={bad('website')} type="url" inputMode="url" autoComplete="off" placeholder="https://" value={value.website} onChange={(website) => set({ website })} />
        <Input label={field('institutions', 'aliases')} hint={t('dl_h_aliases')} optional error={bad('aliases')} autoComplete="off" value={value.aliases} onChange={(aliases) => set({ aliases })} />
        <Input
          label={field('institutions', 'slug')} hint={t('dl_h_slug', { address: `/u/${value.slug || '…'}` })} error={bad('slug')} maxLength={60} autoComplete="off" autoCapitalize="none" spellCheck={false} value={value.slug}
          onChange={(slug) => {
            free.current = !slug;
            set({ slug });
          }}
        />
        <ErrorLine error={error} />
      </div>
    </Sheet>
  );
}
