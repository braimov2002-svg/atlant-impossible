// What a dollar is worth: from the Central Bank every morning, or typed in by hand.
import { useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { needOf } from '../../../shared/catalog';
import { daysBetween, tashkentToday } from '../../../shared/dates';
import { CURRENCIES, type Currency } from '../../../shared/names';
import type { Settings } from '../../../shared/types';
import { api } from '../../api';
import { useFmt, useT } from '../../context';
import { invalidate, put, useAction } from '../../data';
import { office } from '../../i18n/office';
import { useCatalog } from '../../matches';
import { NumberField } from '../../ui/fields';
import { confirm, toast } from '../../ui/float';
import { Banner, Btn, ErrorLine, Fold, stopAtWrong, Switch } from '../../ui/kit';
import { SETTINGS } from './contacts';
import { Dock } from './dock';

type Cur = Exclude<Currency, 'USD'>;
const ALL = CURRENCIES.filter((c): c is Cur => c !== 'USD');
/** The bank publishes on working days; a week without a new rate is no holiday any more. */
const OLD = 7;

export function RatesPart({ kept }: { kept: Settings }) {
  const t = useT(office);
  const f = useFmt();
  const catalog = useCatalog();
  const flip = useAction();
  /** Where the switch is on its way to: it moves at once, and back if the server refuses. */
  const [going, setGoing] = useState<boolean | null>(null);
  const { busy, error, run, clear } = useAction();
  const [own, setOwn] = useState<Partial<Record<Cur, number | null>>>({});
  const [tried, setTried] = useState(false);
  const { rates, rates_on: on, rates_auto: auto } = kept;
  const found = new Set<string | undefined>([
    ...(catalog.data?.countries.filter((x) => x.state === 'open').map((x) => x.currency) ?? []),
    ...(catalog.data?.universities.flatMap((u) => u.programs.flatMap((p) => [...p.fees.map((x) => x.currency), needOf(p, 'funds')?.value?.currency])) ?? []),
  ]);
  // The soum is not in the prices, but every student counts in it.
  const near = ALL.filter((c) => c === 'UZS' || found.has(c)).sort((a, b) => Number(b === 'UZS') - Number(a === 'UZS'));
  const rest = ALL.filter((c) => !near.includes(c));
  const typed = { ...rates, ...own };
  const changed = ALL.filter((c) => (typed[c] ?? null) !== (rates[c] ?? null));
  const bad = (c: Cur) => !(Number(typed[c]) > 0 && Number(typed[c]) < 1e7);
  const old = daysBetween(on, tashkentToday());

  const keep = async (body: object) => {
    put(SETTINGS, await api<Settings>('PUT', SETTINGS, body));
    invalidate('/catalog');
  };
  const undo = () => {
    clear();
    setOwn({});
    setTried(false);
  };
  const turn = async (to: boolean) => {
    // What was typed by hand is lost the next morning.
    if (to && !(await confirm({ title: t('k_on_q'), text: t('k_on_q_text'), yes: t('k_on_yes') }))) return;
    setGoing(to);
    await flip.run(async () => {
      await keep({ rates_auto: to });
      undo();
      toast(t(to ? 'k_is_on' : 'k_is_off'));
    });
    setGoing(null);
  };
  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    flushSync(() => setTried(true));
    if (stopAtWrong(form)) return;
    void run(async () => {
      await keep({ rates: Object.fromEntries(changed.map((c) => [c, typed[c]])) });
      undo();
      toast(t('saved'));
    });
  };
  const grid = (list: Cur[]) => (
    <div className={auto ? 'of-rates read' : 'of-rates'}>
      {list.map((c) =>
        auto ? <p key={c}><span className="muted">{t(c)}</span><b className="tab-num">{rates[c] ? `${f.num(rates[c], rates[c] < 100 ? 4 : 2)} ${c}` : t('unknown')}</b></p> : (
          <NumberField key={c} label={t(c)} unit={c} money value={typed[c] ?? null} onChange={(v) => { if (error) clear(); setOwn({ ...own, [c]: v }); }} error={tried && bad(c) && t('k_bad')} />
        ))}
    </div>
  );
  return (
    <div className="stack g32">
      <section className="stack g16 of-from">
        <div><h2 className="h2">{t('k_from')}</h2><p className="muted">{t('k_why')}</p></div>
        <Switch checked={going ?? auto} disabled={flip.busy} onChange={(v) => void turn(v)} label={t('k_auto')} hint={t(auto ? 'k_auto_hint' : 'k_hand_hint')} />
        <ErrorLine error={flip.error} />
        {old > OLD
          ? <Banner tone="warn" title={t('k_old', { n: old })} action={<Bank />}>{t(auto ? 'k_old_auto' : 'k_old_hand')}</Banner>
          : <div className="cluster g24"><p>{t('k_on', { day: f.day(on) })}</p>{!auto && <Bank />}</div>}
      </section>
      <form className="stack g20" noValidate onSubmit={send}>
        <div><h2 className="h2">{t('k_dollar')}</h2><p className="muted">{t('k_dollar_text')}</p></div>
        {grid(near)}
        {!catalog.loading && rest.length > 0 && <Fold title={t('k_rest')} open={tried && rest.some(bad)}>{grid(rest)}</Fold>}
        {!auto && <Dock dirty={changed.length > 0} busy={busy} error={error} onUndo={undo} />}
      </form>
    </div>
  );
}

function Bank() {
  const t = useT(office);
  return <Btn kind="line" size="s" icon="arrow-up-right" href="https://cbu.uz/uz/arkhiv-kursov-valyut/">{t('k_bank')}</Btn>;
}
