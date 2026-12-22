// A new country, or what an old one is called and counts in. Neither needs a change of the code.
import { CITIZENSHIPS, countryName, CURRENCIES, LANGS, type Lang } from '../../../../shared/names';
import type { DataCountry } from '../../../../shared/types';
import { api } from '../../../api';
import { useApp } from '../../../context';
import { invalidate } from '../../../data';
import { go } from '../../../router';
import { Sheet, toast } from '../../../ui/float';
import { Btn, ErrorLine, Input, Select } from '../../../ui/kit';
import { useWords } from '../facts';
import { useForm } from './form';

/** What the desk and the students read has changed. */
export const settle = () => invalidate('/data', '/staff/dashboard', '/catalog');

/** The time zones of a country, as the browser knows them. */
function zonesOf(code: string): string[] {
  try {
    const place = new Intl.Locale('und', { region: code }) as Intl.Locale & { timeZones?: string[]; getTimeZones?: () => string[] };
    return place.getTimeZones?.() ?? place.timeZones ?? [];
  } catch {
    return [];
  }
}
/** Of several the easternmost: a closing day ends there first. */
const eastOf = (zones: string[]) => {
  const now = new Date();
  const clock = (zone: string) => now.toLocaleString('sv-SE', { timeZone: zone });
  return zones.reduce((a, b) => (clock(b) > clock(a) ? b : a), zones[0] ?? '');
};
const timeIn = (zone: string) => new Date().toLocaleTimeString('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' });
/** 'EUR' → "EUR, euro" */
function moneyName(code: string, lang: Lang) {
  const name = new Intl.DisplayNames([lang, 'en'], { type: 'currency' }).of(code);
  return !name || name === code ? code : `${code}, ${name}`;
}

const NAMES = { en: 'name_en', uz: 'name_uz', ru: 'name_ru' } as const;
/** What a browser has no name for in a language it gives in English: that is left for a person to write. */
const nameIn = (code: string, lang: Lang) => {
  const name = code && countryName(code, lang);
  return lang !== 'en' && name === countryName(code, 'en') ? '' : name;
};
const named = (code: string) => ({
  code, ...(Object.fromEntries(LANGS.map((l) => [NAMES[l], nameIn(code, l)])) as Record<(typeof NAMES)[Lang], string>),
  zone: eastOf(zonesOf(code)),
});

export function CountrySheet({ all, country, code = '', onClose }: { /** Those that are there already. */ all: DataCountry[]; /** The one to correct; left out – a new one. */ country?: DataCountry; /** The new one to begin with. */ code?: string; onClose: () => void }) {
  const { t, f, field } = useWords();
  const { lang } = useApp();
  const last = Math.max(0, ...all.map((c) => c.wave));
  const { value, set, bad, busy, error, body, leave, send } = useForm(
    country
      ? { code: country.code, name_en: country.name.en, name_uz: country.name.uz, name_ru: country.name.ru, currency: country.currency as string, zone: country.zone, wave: String(country.wave) }
      : { ...named(code), currency: '', wave: String(last || 1) },
    (v) => ({
      code: !v.code && t('x_choose'), name_en: !v.name_en.trim() && t('x_required'), name_uz: !v.name_uz.trim() && t('x_required'), name_ru: !v.name_ru.trim() && t('x_required'),
      currency: !v.currency && t('x_choose'), zone: !v.zone && t('x_choose'),
    }),
  );
  const free = CITIZENSHIPS.filter((c) => !all.some((x) => x.code === c)).map((c) => ({ value: c, label: f.country(c) })).sort((a, b) => a.label.localeCompare(b.label, lang));
  const own = zonesOf(value.code);
  const zones = [...new Set([...own, ...(value.zone ? [value.zone] : []), ...Intl.supportedValuesOf('timeZone')])];
  const waves = [...new Set([...all.map((c) => c.wave), last + 1])].sort((a, b) => a - b).map((n) => {
    const names = all.filter((c) => c.wave === n && c.code !== value.code).map((c) => f.text(c.name));
    return { value: String(n), label: `${t('dl_wave', { n })}: ${names.length > 3 ? `${names.slice(0, 3).join(', ')}…` : names.length ? names.join(', ') : t('dl_wave_new')}` };
  });
  const save = () =>
    send(async () => {
      const { code: chosen, wave, ...rest } = value;
      const row = { ...rest, wave: Number(wave) };
      if (country) await api('PATCH', `/data/countries/${chosen}`, { was: country.updated_at, ...row });
      else await api('POST', '/data/countries', { code: chosen, ...row });
      settle();
      onClose();
      if (country) return toast(t('saved'));
      toast(t('dl_country_added', { x: value[NAMES[lang]].trim() }));
      await go(`/staff/data/${chosen}`, { force: true });
    });
  return (
    <Sheet
      title={country ? t('correct_x', { x: f.text(country.name) }) : t('dl_add_country')} onClose={() => leave(onClose)}
      foot={<Btn busy={busy} onClick={save}>{t(country ? 'save' : 'dl_add_country')}</Btn>}
    >
      <div className="stack g20" ref={body}>
        {!country && (
          <>
            <p className="muted">{t('dl_country_starts')}</p>
            <Select label={t('countries')} error={bad('code')} options={free} value={value.code} onChange={(c) => set(named(c))} data-first />
          </>
        )}
        {(['en', 'uz', 'ru'] as const).map((l) => (
          <Input key={l} label={field('countries', NAMES[l])} error={bad(NAMES[l])} maxLength={80} autoComplete="off" value={value[NAMES[l]]} onChange={(v) => set({ [NAMES[l]]: v })} />
        ))}
        <Select
          label={t('f_currency')} error={bad('currency')} value={value.currency} onChange={(currency) => set({ currency })}
          options={[...CURRENCIES].sort().map((c) => ({ value: c, label: moneyName(c, lang) }))}
        />
        <Select
          label={t('f_time_zone')} hint={[own.length > 1 && t('dl_h_zones'), value.zone && t('dl_there_now', { time: timeIn(value.zone) })].filter(Boolean).join(' ')} error={bad('zone')} value={value.zone} onChange={(zone) => set({ zone })}
          options={zones.map((z) => ({ value: z, label: z.replaceAll('_', ' ') }))}
        />
        <Select label={t('f_wave')} hint={t('dl_h_wave')} options={waves} empty={false} value={value.wave} onChange={(wave) => set({ wave })} />
        <ErrorLine error={error} />
      </div>
    </Sheet>
  );
}
