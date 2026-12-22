// One uploaded paper: what it looks like, what its state means, what can be done with it.
import type { ReactNode } from 'react';
import { DOC_TYPES } from '../../shared/names';
import type { DocInfo, Needed } from '../../shared/types';
import { api } from '../api';
import { useFmt, useT } from '../context';
import { invalidate, useAction } from '../data';
import { papers } from '../i18n/papers';
import { DocState, Guide } from '../ui/docs';
import { confirm, toast } from '../ui/float';
import { Banner, Btn, ErrorLine, Facts } from '../ui/kit';
import { FileView } from '../ui/viewer';
import { Asked } from './needed';
import { endsSoon, isBroken, stateOf } from './plan';

/** Our staff fill in some forms themselves. */
export const canReplace = (d: DocInfo) => DOC_TYPES[d.type].by !== 'staff';

export function Opened({ d, need, today, replace, onGone }: {
  d: DocInfo;
  /** What it is uploaded for. */
  need?: Needed;
  today: string;
  /** The button, where it does not stand below the page. */
  replace?: ReactNode;
  onGone: () => void;
}) {
  const t = useT(papers);
  const f = useFmt();
  const { busy, error, run } = useAction();
  const state = stateOf(d, today);
  const remove = async () => {
    if (!(await confirm({ title: t('delete_q'), text: t('delete_text'), yes: t('remove'), danger: true }))) return;
    await run(async () => {
      await api('DELETE', `/documents/${d.id}`);
      invalidate();
      toast(t('deleted'));
      onGone();
    });
  };
  return (
    <div className="stack g20">
      {d.title && d.type !== 'other' && <p className="lead">{d.title}</p>}
      {state === 'rejected' ? <Banner tone="bad" title={t('why')}>{d.reason}</Banner>
        : state === 'expired' ? <Banner tone="bad" title={t('ended', { day: f.day(d.expires_on) })}>{t('get_new')}</Banner>
        : need?.ends || endsSoon(d, today) ? <Banner tone="warn" title={t(need?.ends ? 'ends_early' : 'ends', { day: f.day(d.expires_on) })}>{t('get_new')}</Banner>
        : <div className="stack g4"><DocState state={state} /><p className="muted">{t(state === 'verified' ? 'is_verified' : 'is_uploaded')}</p></div>}
      {replace}
      <FileView url={`/documents/${d.id}/file`} name={d.name} mime={d.mime} size={d.size} />
      <Facts items={[
        [t('f_valid'), !isBroken({ state }) && d.expires_on && f.day(d.expires_on)],
        [t('f_uploaded'), f.day(d.created_at)],
        [t('f_by'), d.by_staff && t('our_staff')],
        [t('f_checked'), d.reviewed_at && f.day(d.reviewed_at)],
        [t('f_used'), d.used || null],
      ]} />
      {need && <Asked i={need} />}
      {canReplace(d) && <Guide type={d.type} part={d.part} />}
      {canReplace(d) && (d.used
        ? <p className="muted">{t('locked')}</p>
        : <div className="stack g8"><div><Btn kind="danger" size="s" icon="trash" busy={busy} onClick={() => void remove()}>{t('delete_btn')}</Btn></div><ErrorLine error={error} /></div>)}
    </div>
  );
}
