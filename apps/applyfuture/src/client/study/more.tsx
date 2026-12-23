// Nobody goes away with nothing: which filter keeps how many programmes away, what one certificate would open,
// which answer is missing. One list of ways on, each with its button.
import { useState, type ReactNode } from 'react';
import { activeKeys, NO_FILTER, openQuestions, relax, results, unlocks, type Found } from '../../shared/find';
import type { Group } from '../../shared/judge';
import type { TestKey } from '../../shared/names';
import type { Question } from '../../shared/profile';
import { useFmt, useT } from '../context';
import { useGiven } from '../given';
import { study } from '../i18n/study';
import { askFor, useSay } from '../say';
import type { IconName } from '../ui/icons';
import { Btn, Fold, Icon, Section } from '../ui/kit';
import type { Key, Wanted } from './address';
import { filterText, without, type Change, type NameOf } from './filters';

interface Way { id: string; icon: IconName; title: ReactNode; text: string; /** Leads to something one can apply to. */ good: boolean; end: ReactNode }

/** For each certificate the result that opens most, and the lower one that is enough for some of them. */
function certificates(list: Found[]): (Key & { min: number; count: number; less?: { min: number; count: number } })[] {
  const seen = new Map<TestKey, { min: number; count: number }[]>();
  for (const { test, ...u } of unlocks(list)) seen.set(test, [...(seen.get(test) ?? []), u]);
  return [...seen].map(([test, [best, less]]) => ({ test, ...best, less }));
}

/** What would show more than there is. `pool`: what the filters choose from; `list`: what they have left. */
export function More({ pool, list, w, plain, steps, start, skip, folded, change, nameOf }: {
  pool: Found[]; list: Found[]; w: Wanted; plain: boolean;
  /** Somebody looks at what is missing: then the certificates come first, not the filters. */
  steps?: boolean;
  /** How many more there would be with another start than the one they chose. */
  start?: { a: number; b: number };
  /** This question stands on the page already. */
  skip?: Question;
  /** One line above the list, which opens; without a list it is the page's answer. */
  folded?: boolean | 'open';
  change: Change; nameOf: NameOf;
}) {
  const t = useT(study);
  const fmt = useFmt();
  const say = useSay();
  const ask = useGiven()?.ask ?? askFor;
  const [all, setAll] = useState(false);
  const gain = ({ a, b, c }: Record<'a' | 'b' | 'c', number>) =>
    plain ? t('gain', { n: a + b + c }) : [a && t('gain_a', { n: a }), b && t('gain_b', { n: b }), !a && !b && t('gain_c', { n: c })].filter(Boolean).join(', ');

  const one = relax(pool, w.f);
  const filters: Way[] = one.map((r) => ({
    id: r.key, icon: r.key === 'q' ? 'magnifying-glass' : 'funnel', good: r.a + r.b > 0, title: t('without', { x: filterText(r.key, w.f, t, fmt, nameOf) }), text: gain(r),
    end: <Btn size="s" kind="line" aria-label={t('take_off', { x: filterText(r.key, w.f, t, fmt, nameOf) })} onClick={() => change({ f: without(w.f, r.key) })}>{t('take')}</Btn>,
  }));
  // No filter alone may be to blame: then only all of them together say what there is. A search has its own line for that.
  if (!w.f.q.trim() && activeKeys(w.f).length > 1) {
    const n = (g: Group, some: Found[]) => some.filter((x) => x.group === g).length;
    const bare = Object.values(results(pool, NO_FILTER).groups).flat();
    const more = { a: n('a', bare) - n('a', list), b: n('b', bare) - n('b', list), c: n('c', bare) - n('c', list) };
    const good = more.a + more.b;
    if (good > Math.max(0, ...one.map((r) => r.a + r.b)) || (!one.length && more.c > 0))
      filters.splice(filters.findIndex((x) => x.good) + 1, 0, { id: 'all', icon: 'funnel', good: good > 0, title: t('without_all'), text: gain(more), end: <Btn size="s" kind="line" onClick={() => change({ f: NO_FILTER })}>{t('clear_all')}</Btn> });
  }
  const certs: Way[] = plain || w.unlock ? [] : certificates(list).slice(0, 3).map(({ test, min, count, less }) => ({
    id: test, icon: 'certificate', good: true, title: fmt.result(test, min),
    text: `${t('key_n', { n: count })}${less ? `, ${t('key_less', { n: less.count, x: fmt.result(test, less.min) })}` : ''}`,
    end: <Btn size="s" kind="line" aria-label={`${t('show')}: ${fmt.result(test, min)}`} onClick={() => change({ unlock: { test, min } })}>{t('show')}</Btn>,
  }));
  const asked: Way[] = plain ? [] : openQuestions(list).filter((x) => x.question !== skip).slice(0, 3).map(({ question, count }) => ({
    id: `q_${question}`, icon: 'question', good: true, title: say.t(`q_${question}`), text: t('open_n', { n: count }),
    end: <Btn size="s" kind="line" aria-label={`${say.t('t_answer')}: ${say.t(`q_${question}`)}`} to={ask(question)}>{say.t('t_answer')}</Btn>,
  }));
  const begin: Way[] = !start || !(start.a + start.b) ? [] : [{
    id: 'start', icon: 'calendar-blank', good: true, title: t('other_start'), text: gain({ ...start, c: 0 }),
    end: <Btn size="s" kind="line" aria-label={`${t('edit')}: ${t('term')}`} to={ask('term')}>{t('edit')}</Btn>,
  }];
  const [good, rest] = [filters.filter((x) => x.good), filters.filter((x) => !x.good)];
  const ways = (steps ? [...asked, ...begin, ...certs, ...good] : [...begin, ...asked, ...good, ...certs, ...rest]).slice(0, 5);
  if (!ways.length) return null;
  const shown = !folded && !all ? ways.slice(0, 3) : ways;
  const title = t(steps ? 'steps_title' : 'more_title');
  const lines = <ul className="rs-ways">{shown.map((x) => <li key={x.id}><Icon name={x.icon} /><div><p><b>{x.title}</b><span>{x.text}</span></p>{x.end}</div></li>)}</ul>;
  if (folded) return <div className="rs-more"><Fold title={title} open={folded === 'open'}>{lines}</Fold></div>;
  return (
    <Section title={title}>
      {lines}
      {shown.length < ways.length && <Btn kind="quiet" className="rs-rest" onClick={() => setAll(true)}>{t('show_all')}</Btn>}
    </Section>
  );
}
