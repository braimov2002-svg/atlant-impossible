// What became of the applications, month by month.
import { tashkentToday } from '../../../shared/dates';
import { monthNames } from '../../../shared/notify';
import type { Dashboard } from '../../../shared/types';
import { useApp, useT } from '../../context';
import { desk } from '../../i18n/desk';
import { Section } from '../../ui/kit';

const KEYS = ['sent', 'accepted', 'rejected'] as const;
export function Results({ months }: { months: Dashboard['results'] }) {
  const t = useT(desk);
  const { lang } = useApp();
  const from = months.findIndex((m) => KEYS.some((k) => m[k]));
  if (from < 0) return null;
  // Newest first, and nothing from before the first application.
  const rows = months.slice(from).reverse();
  const most = Math.max(...rows.flatMap((m) => KEYS.map((k) => m[k])));
  const year = tashkentToday().slice(0, 4);
  const name = ({ month }: { month: string }) => `${monthNames(lang)[Number(month.slice(5)) - 1]}${month.startsWith(year) ? '' : ` ${month.slice(0, 4)}`}`;
  return (
    <Section title={t('results')}>
      <table className="table dk-results" aria-label={t('results')}>
        <thead><tr><th scope="col">{t('month')}</th>{KEYS.map((k) => <th key={k} scope="col">{t(`res_${k}`)}</th>)}</tr></thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.month}>
              <th scope="row">{name(m)}</th>
              {KEYS.map((k) => <td key={k}><span className="dk-bar"><b>{m[k]}</b><i style={{ width: `${(m[k] / most) * 100}%` }} /></span></td>)}
            </tr>
          ))}
        </tbody>
        {rows.length > 1 && <tfoot><tr><th scope="row">{t('total')}</th>{KEYS.map((k) => <td key={k}><b>{rows.reduce((n, m) => n + m[k], 0)}</b></td>)}</tr></tfoot>}
      </table>
    </Section>
  );
}
