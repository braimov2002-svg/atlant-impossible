// An institution in a list of the desk: what students see of it, and what somebody has to do about it.
import type { DataPlace } from '../../../../shared/types';
import type { IconName } from '../../../ui/icons';
import { Mark, type Tone } from '../../../ui/kit';
import { useWords, type RowWords } from '../facts';

/** `waits`: published, only its country is not open. `unseen`: published, but what students rely on is not confirmed (any more). */
export type PlaceState = DataPlace['state'] | 'waits' | 'unseen';
export const stateOf = (x: DataPlace, open: boolean): PlaceState => (x.state !== 'published' || x.active ? x.state : open ? 'unseen' : 'waits');

const LOOKS: Record<PlaceState, [Tone, IconName]> = {
  draft: ['warn', 'pencil-simple'], published: ['ok', 'check-circle'], hidden: ['off', 'eye-slash'], waits: ['off', 'clock'], unseen: ['bad', 'eye-slash'],
};
export function PlaceMark({ state }: { state: PlaceState }) {
  const { t } = useWords();
  const [tone, icon] = LOOKS[state];
  return <Mark tone={tone} icon={icon}>{t(`dl_p_${state}`)}</Mark>;
}

/** Everything of it is compared; only an administrator has to publish it. */
export const isReady = (x: DataPlace) => x.state === 'draft' && x.recognised && x.confirmed > 0 && !x.drafts;

/** What waits to be done about it, in words; nothing for one that is hidden on purpose. */
export const todoOf = (x: DataPlace, open: boolean, { t }: RowWords): string[] =>
  x.state === 'hidden' ? [] : [
    !x.programs && t('dl_t_programs'),
    x.drafts > 0 && t('dl_to_compare', { n: x.drafts }),
    x.old > 0 && t('dl_t_old', { n: x.old }),
    x.reports > 0 && t('dl_t_reports', { n: x.reports }),
    !x.recognised && t('dl_t_recognition'),
    (x.state === 'draft' ? x.programs > 0 && !x.drafts && !x.confirmed : stateOf(x, open) === 'unseen' && (x.recognised || !x.confirmed)) && t('dl_t_confirm'),
    isReady(x) && t('dl_t_publish'),
  ].filter((s) => s !== false);
