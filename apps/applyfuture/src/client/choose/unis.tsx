// One chosen university: which programme, and when. Each round says until which day, and how sure that day is.
import type { Chosen, Round } from '../../shared/choose';
import { onCondition } from '../../shared/ways';
import { useFmt, useT } from '../context';
import { choose } from '../i18n/choose';
import { Link } from '../router';
import { askFor, isUnseen, isUnseenIntake } from '../say';
import { programPath } from '../study/row';
import { Btn, Flag, Icon, IconBtn, Select, Tag } from '../ui/kit';
import { Tile } from '../ui/tile';
import { useStandText } from '../way/words';
import { changeChoice, dropChoice } from './store';

/** «26-fevralgacha qabul qiladi» and the days that are left. */
export function useRoundText() {
  const t = useT(choose);
  const f = useFmt();
  /** `unseen`: somebody has entered this start, but nobody has compared its days yet. */
  return (r: Round, unseen = false): { text: string; left?: string; soon?: boolean } => {
    if (r.early) return { text: t('r_early') };
    if (r.state === 'over') return { text: r.close ? t('r_over_on', { day: f.day(r.close) }) : t('r_over') };
    if (r.state === 'silent' && unseen) return { text: t('r_unchecked') };
    if (r.state === 'silent' || r.state === 'expected') return { text: t(`r_${r.state}`) };
    const until = r.close && t(r.sure ? 'r_until' : 'r_about', { day: f.day(r.close) });
    if (r.opens) return { text: [t(r.sure ? 'r_soon' : 'r_soon_about', { day: f.day(r.opens) }), until].filter(Boolean).join('. ') };
    if (r.passed) return { text: t('r_passed', { day: f.day(r.passed) }) };
    const text = r.state === 'unsaid' ? [t('r_unsaid'), until].filter(Boolean).join('. ') : until || t('r_open');
    return { text, ...(r.close ? { left: [f.inDays(r.left!).replace(/^(\d+) /, '$1\u00a0'), !r.makes && t('r_short')].filter(Boolean).join(', '), soon: !r.makes || r.left! <= 14 } : {}) };
  };
}

export function Uni({ c, app }: { c: Chosen; /** The application there is already for this very start. */ app?: number }) {
  const t = useT(choose);
  const f = useFmt();
  const stand = useStandText();
  const { university: u, reading, options, rounds, round, why } = c;
  const { found } = reading;
  /** The question they left open: its answer may change what stands here. */
  const ask = reading.group === 'answers' ? reading.asks[0] : undefined;
  // Days that nobody has compared yet are told with the start they belong to.
  const says = stand({ university: u, group: reading.group, best: { ...reading, unsaid: reading.unsaid.filter((c) => !isUnseen(c)) }, more: [] });
  const name = (r: typeof reading) => f.text(r.found.program.name) + (r.group === 'no' ? ` (${t('not_fit')})` : '');
  return (
    <li className="ch-uni panel" data-uni={u.slug}>
      <div className="ch-head">
        <Tile word={u.slug} size={48} />
        <div>
          <h3 className="h3"><Link to={programPath(found)}>{u.name}</Link></h3>
          <p className="muted"><Flag country={u.country} /> {u.city}, {f.country(u.country)}{u.demo && <> <Tag>DEMO</Tag></>}</p>
        </div>
        <IconBtn icon="x" label={t('drop', { uni: u.name })} onClick={() => dropChoice([u.id])} />
      </div>
      {options.length > 1
        ? <Select label={t('program')} empty={false} value={found.base.code} onChange={(program) => changeChoice(u.id, { program })} options={options.map((r) => ({ value: r.found.base.code, label: name(r) }))} />
        : <p><span className="muted">{t('program')}:</span> <b>{name(reading)}</b></p>}
      {(reading.group !== 'now' || onCondition(reading)) && (says.text || says.asks) && (
        <div className="ch-stand">
          <Icon name="info" size={18} />
          <div>
            {says.text && <p>{f.upper(says.text)}</p>}
            {says.asks && <p>{says.asks}</p>}
            {says.instead && <p>{says.instead}</p>}
            {ask && round && <p>{t('tell_later')}</p>}
            {ask && <Link className="link ch-tell" to={askFor(ask)}>{t('tell_it')}</Link>}
          </div>
        </div>
      )}
      <Rounds id={u.id} unseen={found.program.intakes.filter(isUnseenIntake).map((i) => i.term)} rounds={rounds} round={round} why={why} />
      {app && <p className="ch-have"><Icon name="check-circle/fill" size={20} />{t('have_app')} <Btn kind="quiet" size="s" to={`/apps/${app}`}>{t('open_app')}</Btn></p>}
    </li>
  );
}

function Rounds({ id, unseen, rounds, round, why }: { id: number; unseen: string[] } & Pick<Chosen, 'rounds' | 'round' | 'why'>) {
  const t = useT(choose);
  const f = useFmt();
  const say = useRoundText();
  if (!rounds.length) return <p className="ch-stand"><Icon name="info" size={18} />{t('no_days')} {t('no_round')}</p>;
  return (
    <fieldset className="ch-rounds">
      <legend className="field-label">{t('intake')}</legend>
      {rounds.map((r) => {
        const { text, left, soon } = say(r, unseen.includes(r.term));
        const on = r === round;
        const inside = (
          <span>
            <b>{f.upper(f.term(r.term))}</b>
            <span>{text}{left && !soon && `, ${left}`}</span>
            {left && soon && <span className="ch-soon"><Icon name="clock-countdown" size={18} />{f.upper(left)}</span>}
            {on && why && why !== 'mine' && <span className="ch-why"><Icon name="check" size={18} />{t(`why_${why}`)}</span>}
          </span>
        );
        // What nobody can choose is told, and is no button.
        return r.can
          ? <label key={r.term} className="ch-round"><input type="radio" name={`round-${id}`} value={r.term} checked={on} onChange={() => changeChoice(id, { term: r.term })} />{inside}</label>
          : <div key={r.term} className="ch-round off" data-state={r.state}><Icon name={r.state === 'expected' ? 'clock' : 'minus'} size={20} />{inside}</div>;
      })}
      {!round && <p className="ch-stand"><Icon name="info" size={18} />{t('no_round')}</p>}
    </fieldset>
  );
}
