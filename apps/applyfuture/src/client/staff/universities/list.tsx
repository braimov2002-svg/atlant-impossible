// Every university the admin keeps, also those students do not see, and how old its numbers are.
import { addDays, tashkentToday } from '../../../shared/dates';
import type { Country } from '../../../shared/names';
import { useFmt, useT } from '../../context';
import { useGet } from '../../data';
import { unis } from '../../i18n/universities';

export interface UniLine {
  id: number;
  slug: string;
  name: string;
  name_local?: string;
  aliases: string[];
  country: Country;
  city: string;
  active: boolean;
  checked_at: string;
  /** Without it the numbers were only collected from the site. */
  checked_by?: 'staff';
  /** By hand: a file no longer changes it. */
  edited: boolean;
  programs: number;
  applications: number;
}
export const useUniversities = (on = true) => useGet<{ universities: UniLine[] }>(on ? '/admin/universities' : null);

type Seen = Pick<UniLine, 'checked_at' | 'checked_by'>;
/** Prices and dates change every season: after 90 days they are compared with the site again. */
const isOld = (u: Seen) => u.checked_at < addDays(tashkentToday(), -90);
/** What nobody sees can wait. */
export const mustCheck = (u: UniLine) => u.active && (!u.checked_by || isOld(u));

/** Whether our staff have compared it with the site, and when. */
export function Checked({ u }: { u: Seen }) {
  const t = useT(unis);
  const f = useFmt();
  const day = f.day(u.checked_at);
  const [tone, word, when] = !u.checked_by ? ['off', t('c_new'), t('c_gathered', { day })] : isOld(u) ? ['warn', t('c_old'), t('c_last', { day })] : ['ok', t('c_checked'), day];
  return <span className="un-checked"><span className={`mark ${tone}`}>{word}</span><span className="small muted">{when}</span></span>;
}
