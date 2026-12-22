// One university in the list: where it is, what it costs, until when, and the answer.
import type { ReactNode } from 'react';
import type { Program } from '../../shared/catalog';
import type { Evaluation } from '../../shared/match';
import type { Match } from '../../shared/suggest';
import { useFmt, useT } from '../context';
import { places } from '../i18n/places';
import { Link } from '../router';
import { Flag, Icon, Signal } from '../ui/kit';
import { Tile } from '../ui/tile';
import type { Words } from './words';

/** What a year costs, and until when the doors are open. */
export function Terms({ program, ev, words }: { program: Program; ev: Evaluation; words: Words }) {
  const price = words.price(program);
  const door = words.door(ev);
  // Two weeks are little time for papers.
  const soon = door.days !== undefined && door.days <= 14;
  return (
    <>
      <span><span>{price.text}</span>{price.own && <small>{price.own}</small>}</span>
      <span className={soon ? 'pl-soon' : ''}><span>{soon && <Icon name="clock-countdown" size={18} />}{door.text}</span>{door.left && <small>{door.left}</small>}</span>
    </>
  );
}

export function Place({ m, words, query = '', plain, star }: {
  m: Match;
  words: Words;
  /** Added to the address when the list shows another programme than the page would open with. */
  query?: string;
  /** Without an answer: nobody has told us about themselves. */
  plain?: boolean;
  star?: ReactNode;
}) {
  const t = useT(places);
  const f = useFmt();
  const { university: u, best: { program, ev } } = m;
  return (
    <li className={`pl-row ${plain ? 'plain' : ''}`}>
      <Tile word={u.slug} size={64} />
      <div className="pl-who">
        {/* The link covers the whole line; the star lies above it. */}
        <Link className="row-title pl-open" to={`/u/${u.slug}${query}`}>{u.name}</Link>
        <span className="row-sub pl-where"><Flag country={u.country} />{u.city}, {f.country(u.country)}</span>
      </div>
      {!plain && (
        <div className="pl-chance">
          <Signal verdict={ev.verdict}>{words.why(ev)}</Signal>
          <span className="small muted">{t('v_met', { met: ev.met, total: ev.total })}</span>
        </div>
      )}
      <div className="pl-facts">
        <span>{f.text(program.name)}</span>
        <Terms program={program} ev={ev} words={words} />
      </div>
      {star}
    </li>
  );
}
