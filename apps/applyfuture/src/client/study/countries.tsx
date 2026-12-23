// Which countries there are: how much of each has been entered, and those one can only wait for so far.
import { useEffect, useState, type ReactNode } from 'react';
import type { CountryInfo } from '../../shared/catalog';
import type { Country } from '../../shared/names';
import { useApp, useErrorText, useFmt, useT } from '../context';
import { useGet } from '../data';
import { study } from '../i18n/study';
import { useSay } from '../say';
import { Sheet, toast } from '../ui/float';
import { Btn, Flag, Icon, Row, Rows, Section } from '../ui/kit';
import { presses } from './presses';

/** Nothing to see there yet: announced, or open while its first institutions are still being checked. */
export const awaited = (k: CountryInfo) => k.state === 'soon' || !k.entered;

const press = presses<Country>('/catalog/notify', 'countries');
/** The country a visitor wanted to hear about, while they sign in; only this window knows it. */
const WISH = 'apply_tell';

export interface Telling {
  /** Our staff wait for nothing. */
  able: boolean;
  has: (code: Country) => boolean;
  flip: (k: CountryInfo) => void;
  /** Where a visitor is asked to sign in first. */
  sheet: ReactNode;
}
export function useTelling(countries: CountryInfo[]): Telling {
  const { user } = useApp();
  const t = useT(study);
  const f = useFmt();
  const text = useErrorText();
  /** What a visitor has pressed: they are asked to sign in first. */
  const [guest, setGuest] = useState<Country | null>(null);
  const student = user?.role === 'student';
  const { data } = useGet<{ countries: Country[] }>(student ? '/catalog/notify' : null);
  const has = (code: Country) => !!data?.countries.includes(code);
  const tell = async (k: CountryInfo, on: boolean) => {
    if (await press(k.code, on, (e) => toast(text(e), { tone: 'bad' }))) toast(t(on ? 'told_x' : 'untold_x', { x: f.text(k.name) }));
  };
  const flip = (k: CountryInfo) => (student ? void tell(k, !has(k.code)) : setGuest(k.code));
  const remember = () => {
    try {
      sessionStorage.setItem(WISH, guest!);
    } catch { /* without a memory they press once more */ }
  };
  // Back from signing in: what they came for is done without asking again.
  const ready = !!data;
  useEffect(() => {
    if (!ready) return;
    try {
      const k = countries.find((x) => x.code === sessionStorage.getItem(WISH) && awaited(x));
      sessionStorage.removeItem(WISH);
      if (k && !has(k.code)) void tell(k, true);
    } catch { /* no memory, no wish */ }
  }, [ready]);
  const next = `?next=${encodeURIComponent(location.pathname + location.search)}`;
  const sheet = guest && (
    <Sheet title={t('tell_title')} onClose={() => setGuest(null)} foot={<><Btn kind="line" to={`/login${next}`} onClick={remember}>{t('sign_in')}</Btn><Btn to={`/register${next}`} onClick={remember}>{t('register')}</Btn></>}>
      <p>{t('tell_text')}</p>
    </Sheet>
  );
  return { able: !user || student, has, flip, sheet };
}

/** The countries somebody has chosen that have nothing to show yet. */
export function Awaited({ countries, telling: { able, has, flip } }: { countries: CountryInfo[]; telling: Telling }) {
  const t = useT(study);
  const f = useFmt();
  return (
    <ul className="rs-awaited">
      {countries.map((k) => {
        const [name, on] = [f.text(k.name), has(k.code)];
        return (
          <li key={k.code}>
            <Flag country={k.code} />
            <p><b>{name}</b><span>{t(k.state === 'soon' ? 'not_in' : 'checking')}</span></p>
            {able && <Btn size="s" kind={on ? 'soft' : 'line'} icon={on ? 'bell/fill' : 'bell'} aria-label={t(on ? 'told_x' : 'tell_x', { x: name })} onClick={() => flip(k)}>{t(on ? 'telling' : 'tell')}</Btn>}
          </li>
        );
      })}
    </ul>
  );
}

/** So many of them one looks through at a glance. */
const FEW = 8;
/** All other countries that are announced: one press, and we write when it is time. */
export function Soon({ countries, telling: { able, has, flip } }: { countries: CountryInfo[]; telling: Telling }) {
  const t = useT(study);
  const f = useFmt();
  const { lang } = useApp();
  const [all, setAll] = useState(false);
  if (!countries.length) return null;
  const list = countries.map((k) => ({ k, name: f.text(k.name) })).sort((a, b) => a.name.localeCompare(b.name, lang));
  // What one waits for already is never hidden.
  const shown = all || list.length <= FEW + 2 ? list : list.filter(({ k }, i) => i < FEW || has(k.code));
  return (
    <Section title={t('soon')}>
      <p className="muted">{t(able ? 'soon_text' : 'soon_staff')}</p>
      <ul className="rs-soon">
        {shown.map(({ k, name }) => (
          <li key={k.code}>
            {able ? (
              <button type="button" className="rs-place" aria-pressed={has(k.code)} aria-label={t('tell_x', { x: name })} onClick={() => flip(k)}>
                <Flag country={k.code} />{name}<Icon name={has(k.code) ? 'bell/fill' : 'bell'} size={18} />
              </button>
            ) : <span className="rs-place"><Flag country={k.code} />{name}</span>}
          </li>
        ))}
      </ul>
      {shown.length < list.length && <Btn kind="quiet" className="rs-rest" onClick={() => setAll(true)}>{t('show_all')}</Btn>}
    </Section>
  );
}

/** How much of the official list has been entered. We never call it complete. */
export function Coverage({ countries }: { countries: CountryInfo[] }) {
  const t = useT(study);
  const say = useSay();
  const { f } = say;
  if (!countries.length) return null;
  const sum = ({ list, entered: n }: CountryInfo) => (list ? t(n ? 'cover_n' : 'cover_none', { n, total: list.count }) : t(n ? 'cover_own' : 'cover_zero', { n }));
  return (
    <Section title={t('cover')}>
      <p className="muted">{t('cover_text')}</p>
      <Rows label={t('cover')}>
        {countries.map((k) => (
          <Row key={k.code} lead={<Flag country={k.code} />} title={f.text(k.name)} sub={sum(k)}>
            {k.list && <span className="origin confirmed"><a href={k.list.url} target="_blank" rel="noreferrer">{k.list.name}<Icon name="arrow-up-right" size={14} /></a><span>{say.t('checked', { day: f.day(k.list.at) })}</span></span>}
          </Row>
        ))}
      </Rows>
    </Section>
  );
}
