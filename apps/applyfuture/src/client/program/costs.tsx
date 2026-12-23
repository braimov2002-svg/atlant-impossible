// What it costs: every fee in the money of the page and in dollars, and the grants there are.
import type { ReactNode } from 'react';
import { FEE_KINDS, type Fee } from '../../shared/catalog';
import type { Found } from '../../shared/find';
import { inUsd, type Rates } from '../../shared/rounds';
import { useT } from '../context';
import { program as words } from '../i18n/program';
import { useSay } from '../say';
import { Origin } from '../ui/checks';
import { Facts } from '../ui/kit';
import { Part } from './part';

/** Nobody decides without these two: when they are not determined, that is said in their place. */
const ALWAYS: Fee['kind'][] = ['tuition', 'application'];

export function Costs({ x, rates, on }: { x: Found; rates: Rates; /** The day of the rates. */ on: string }) {
  const t = useT(words);
  const say = useSay();
  const { f } = say;
  const { university: u, program: p } = x;

  const dollars = (fee: Fee) => {
    if (fee.kind === 'tuition') return x.price && (fee.currency !== 'USD' || fee.per !== 'year') && x.price.max > 0 ? say.price(x.price) : '';
    if (fee.currency === 'USD' || !fee.min) return '';
    const [min, max] = [inUsd(fee.min, fee.currency, rates), inUsd(fee.max ?? fee.min, fee.currency, rates)];
    return min === null || max === null ? '' : `${f.usd(min, max)}${fee.per === 'once' ? '' : ` ${t(`per_${fee.per}`)}`}`;
  };
  const price = (fee: Fee) =>
    fee.min === null ? t('undetermined') : !fee.min && !fee.max ? (fee.kind === 'tuition' ? say.t('no_tuition') : t('no_fee')) : `${f.fee(fee)}${fee.per === 'once' && fee.kind !== 'application' ? `, ${t('once')}` : ''}`;
  const row = (fee: Fee): [ReactNode, ReactNode] => [
    t(`fee_${fee.kind}`),
    <span className="pg-value">
      <span className={fee.min === null ? 'pg-open' : undefined}>{price(fee)}</span>
      {dollars(fee) && <span className="pg-usd">{dollars(fee)}</span>}
      {fee.min !== null && fee.year && <small>{f.upper(t('for_year', { year: fee.year }))}</small>}
      {fee.note && <small>{f.text(fee.note)}</small>}
      <Origin proof={fee.proof} sources={u.sources} term={fee.term} />
    </span>,
  ];
  const rows = FEE_KINDS.flatMap((kind): [ReactNode, ReactNode][] => {
    const here = p.fees.filter((fee) => fee.kind === kind);
    return here.length ? here.map(row) : ALWAYS.includes(kind) ? [[t(`fee_${kind}`), <span className="pg-value"><span className="pg-open">{t('undetermined')}</span></span>]] : [];
  });
  const open = FEE_KINDS.filter((kind) => kind !== 'other' && !ALWAYS.includes(kind) && !p.fees.some((fee) => fee.kind === kind));
  return (
    <Part id="costs" title={t('costs')} brief={[say.price(x.price), p.grants.length > 0 && t('b_grants', { n: p.grants.length })].filter(Boolean).join(', ')}>
      <div className="stack">
        <Facts items={rows} />
        {open.length > 0 && <p className="pg-hint">{t('not_set', { list: open.map((kind) => t(`fee_${kind}`).toLowerCase()).join(', ') })}</p>}
        {p.fees.some((fee) => fee.min && fee.currency !== 'USD') && <p className="small muted">{t('rate_day', { day: f.day(on) })}</p>}
        <div className="pg-grants">
          <h3 className="h3">{t('grants')}</h3>
          {p.grants.length > 0 ? (
            <ul>
              {p.grants.map((g, i) => (
                <li key={i} className="pg-value">
                  <b>{f.text(g.name)}</b>
                  {g.covers && <span>{t(`covers_${g.covers}`)}</span>}
                  {g.note && <span className="small">{f.text(g.note)}</span>}
                  <Origin proof={g.proof} sources={u.sources} term={g.term} />
                </li>
              ))}
            </ul>
          ) : <p className="muted">{t('no_grants')}</p>}
        </div>
      </div>
    </Part>
  );
}
