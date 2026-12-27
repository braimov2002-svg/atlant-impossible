// The page's answer: how many papers are still needed, and the one thing to do about it.
import type { AppDetail, AppRow, Needed } from '../../shared/types';
import { ApiError } from '../api';
import { useReadyText } from '../choose/send';
import { useApp, useErrorText, useT } from '../context';
import { choose } from '../i18n/choose';
import { papers } from '../i18n/papers';
import { Link } from '../router';
import { Banner, Btn, Meter } from '../ui/kit';
import { useDue } from './needed';
import { isBroken, type Plan } from './plan';

/** Every paper is here: several applications go with one press. A single one is sent from its own page, and one that came back is named first. */
export const sendsAll = (plan: Plan, ready: AppDetail[]) => !plan.open.length && ready.length > 1 && !ready.some((a) => a.status === 'fix');

export function Answer({ plan, apps, today, next, onNext, waits, ready, onSend }: { plan: Plan; apps: AppRow[]; today: string; next: Needed | undefined; onNext: () => void; /** How many of those still needed lie on this device and wait for a word. */ waits: number; /** Lacking nothing at all. */ ready: AppDetail[]; onSend: () => void }) {
  const t = useT(papers);
  const due = useDue(apps, today);
  const { features } = useApp();
  const error = useErrorText();
  const left = plan.open.length;
  const c = useT(choose);
  const sending = useReadyText(ready);
  const send = sendsAll(plan, ready);
  const still = t(plan.open.every(isBroken) ? 'swap' : 'need', { n: left });
  let title: string;
  let text: string;
  let to: [label: string, path: string] | null = null;

  if (left && plan.basic) {
    [title, text] = [left < plan.total ? still : t('basics', { n: left }), t('basics_text')];
  } else if (left) {
    const near = plan.stops.find((s) => s.left)!;
    title = still;
    text = `${t(near.left === left ? 'for_all' : 'for_some', { k: near.left, uni: near.university.name })} ${due(near, true)}`;
  } else if (plan.basic) {
    [title, text, to] = [t('basics_done'), t('basics_done_text'), [t('choose_uni'), '/study']];
  } else if (plan.stops.length) {
    const [ready] = plan.stops;
    [title, text, to] = [t('ready'), `${t('ready_text', { uni: ready.university.name })} ${due(ready, true)}`, [t('open_app'), `/apps/${ready.id}`]];
  } else {
    [title, text, to] = [t('rest'), t('rest_text'), [t('rest_btn'), '/apps']];
  }

  // The one thing to do now is to say yes to those that are on this device already: that button stands above.
  if (waits) [title, text] = [left > waits ? t('need', { n: left - waits }) : c('held_waits_all'), c('held_waits_n', { n: waits })];
  if (send) [title, text] = [t('ready'), `${c('ready_big', { n: ready.length })}. ${sending}`];

  return (
    <>
      {!features.files && <Banner tone="warn">{error(new ApiError('storage_off', 503))}</Banner>}
      <section className="panel brand pa-answer">
        <h2 className="answer">{title}</h2>
        <p className="lead">{text}</p>
        {left > 0 && left < plan.total && <Progress done={plan.total - left} total={plan.total} />}
        {send ? <div className="cluster"><Btn size="l" icon="paper-plane-tilt" onClick={onSend}>{c('send_open')}</Btn>{to && <Link className="link pa-open" to={to[1]}>{to[0]}</Link>}</div>
          : waits ? null
          : to ? <Btn size="l" to={to[1]}>{to[0]}</Btn>
          : next && isBroken(next) ? <Btn size="l" icon="swap" onClick={onNext}>{t('replace_btn')}</Btn>
          : <Btn size="l" icon="upload-simple" onClick={onNext}>{t(left < plan.total ? 'next_btn' : 'first_btn')}</Btn>}
      </section>
    </>
  );
}

/** One station for each paper; too many of them become a plain bar. */
function Progress({ done, total }: { done: number; total: number }) {
  const t = useT(papers);
  const words = t('ready_n', { done, total });
  return (
    <div className="pa-progress">
      {total > 24 ? <Meter value={done} max={total} label={words} /> : (
        <ol className="route mini" aria-hidden="true">{Array.from({ length: total }, (_, i) => <li key={i} className={i < done ? 'done' : 'next'}><span className="st-dot" /></li>)}</ol>
      )}
      <span>{words}</span>
    </div>
  );
}
