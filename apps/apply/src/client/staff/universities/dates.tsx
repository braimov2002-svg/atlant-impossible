// When one may apply: every start of studies with its days.
import type { Intake } from '../../../shared/catalog';
import { tashkentToday } from '../../../shared/dates';
import { isOpen } from '../../../shared/match';
import { useFmt, useT } from '../../context';
import { places } from '../../i18n/places';
import { unis } from '../../i18n/universities';
import { toast } from '../../ui/float';
import { Btn, Tag, Tick } from '../../ui/kit';
import { useDraft, useProgram } from './draft';
import { At, Day, Item, Month, Num, One } from './fields';
import { useSay } from './say';

const DAYS = ['open', 'close', 'docs_by', 'result', 'start'] as const;
/** The same day a year later; 29 February becomes the 28th. */
const yearOn = (day: string | null | undefined) => {
  if (!day) return null;
  return `${Number(day.slice(0, 4)) + 1}${day.slice(4).replace('-02-29', '-02-28')}`;
};
const nextTerm = (n: Intake) => `${Number(n.term.slice(0, 4)) + 1}${n.term.slice(4)}`;

export function Dates({ i }: { i: number }) {
  const t = useT(unis);
  const w = useT(places);
  const f = useFmt();
  const say = useSay();
  const { p, put, at } = useProgram(i);
  const { flip } = useDraft();
  const add = (n: Intake) => {
    put({ intakes: [...p.intakes, n] });
    flip(`${at}.intakes[${p.intakes.length}]`, true);
  };
  const again = (n: Intake) => {
    const next: Intake = { ...n, ...Object.fromEntries(DAYS.map((k) => [k, yearOn(n[k])])), term: nextTerm(n), sure: false };
    add(next);
    toast(t('next_year_done', { term: f.term(next.term) }));
  };
  const today = tashkentToday();
  return (
    <div className="stack g24">
      <div className="stack g20">
        {p.intakes.length > 0 ? (
          <ul className="un-items" aria-label={w('dates')}>
            {p.intakes.map((n, j) => {
              const path = `${at}.intakes[${j}]`;
              const change = (x: Partial<Intake>) => put({ intakes: p.intakes.map((y, k) => (k === j ? { ...y, ...x } : y)) });
              const over = !!n.term && !isOpen(n, today);
              const day = (k: (typeof DAYS)[number], label: string, hint?: string) => <Day path={`${path}.${k}`} label={label} hint={hint} value={n[k]} onChange={(v) => change({ [k]: v })} />;
              const twice = p.intakes.some((x) => x.term === nextTerm(n) && (x.close ?? null) === yearOn(n.close));
              return (
                <Item
                  key={j} path={path} title={n.term ? say.term(n.term) : t('no_term')} sub={say.until(n)} mark={over ? <Tag>{t('i_over')}</Tag> : undefined}
                  drop={t('drop_intake')} onDrop={() => put({ intakes: p.intakes.filter((_, k) => k !== j) })}
                >
                  <div className="cols">
                    <Month path={`${path}.term`} label={t('l_term')} value={n.term} onChange={(term) => change({ term })} />
                    {day('start', t('l_start'), t('h_start'))}
                    {day('open', w('d_open'))}
                    {day('close', w(n.soft ? 'd_soft' : 'd_close'))}
                    {day('docs_by', w('d_docs'), t('h_docs_by'))}
                    {day('result', w('d_result'))}
                  </div>
                  <One
                    path={`${path}.sure`} label={t('l_sure')} value={n.sure ? 'yes' : 'no'} onChange={(v) => change({ sure: v === 'yes' })}
                    options={[{ value: 'yes', label: t('sure_yes') }, { value: 'no', label: t('sure_no') }]}
                  />
                  <At path={`${path}.soft`}>{(error) => <><Tick checked={!!n.soft} onChange={(soft) => change({ soft })} hint={t('h_soft')}>{t('l_soft')}</Tick>{error && <p className="field-error">{error}</p>}</>}</At>
                  {n.term && !twice && <Btn kind="line" size="s" icon="copy" className="un-self" onClick={() => again(n)}>{t('next_year')}</Btn>}
                </Item>
              );
            })}
          </ul>
        ) : <p className="muted">{t('no_intakes')}</p>}
        <At path={`${at}.intakes`}>{() => <Btn kind="line" icon="plus" className="un-self" onClick={() => add({ term: '', sure: false })}>{t('add_intake')}</Btn>}</At>
      </div>
      <div className="cols"><Num path={`${at}.result_weeks`} optional label={t('l_weeks')} hint={t('h_weeks')} unit={t('u_weeks')} value={p.result_weeks} onChange={(result_weeks) => put({ result_weeks })} /></div>
    </div>
  );
}
