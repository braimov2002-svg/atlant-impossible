// Choosing in the results: a box at each university, and a bar that stays in reach and leads on.
import { MOST } from '../../shared/choose';
import type { UniversityWay, WayGroup } from '../../shared/ways';
import { useApp, useT } from '../context';
import { choose } from '../i18n/choose';
import { toast } from '../ui/float';
import { Btn, Icon } from '../ui/kit';
import { Bar } from './bar';
import { toggleChoice, useChoice, useLiveChoice } from './store';
import '../css/choose.css';

/** Where nothing, or one thing, still stands in between. */
const GROUPS: WayGroup[] = ['now', 'answers', 'waiting', 'step'];
/** Our staff look at the results of others; they apply nowhere. */
export function usePicks(g?: WayGroup): boolean {
  const { user } = useApp();
  return (!user || user.role === 'student') && (!g || GROUPS.includes(g));
}

export function Pick({ u }: { u: UniversityWay }) {
  const t = useT(choose);
  const choice = useChoice();
  const { id, name } = u.university;
  const on = choice.some((c) => c.id === id);
  const flip = () => (!on && choice.length >= MOST ? toast(t('full', { n: MOST }), { tone: 'bad' }) : toggleChoice({ id, program: u.best.found.base.code }));
  return (
    <label className="ch-pick">
      <input type="checkbox" checked={on} onChange={flip} aria-label={t('pick', { uni: name })} />
      <span aria-hidden="true"><Icon name="check" size={18} /></span>
    </label>
  );
}
export const PickHint = () => <p className="wy-hint">{useT(choose)('pick_hint')}</p>;

export function ChoiceBar() {
  const t = useT(choose);
  const { choice } = useLiveChoice();
  if (!choice.length) return null;
  return (
    <Bar label={t('title')}>
      <b role="status">{t('picked', { n: choice.length })}</b>
      <Btn icon="arrow-right" to="/choose">{t('go_on')}</Btn>
    </Bar>
  );
}
