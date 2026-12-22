// The end of a form that is saved by itself: while something is not saved it stays in sight.
import { useT } from '../../context';
import { office } from '../../i18n/office';
import { useUnsaved } from '../../ui/float';
import { Btn, ErrorLine } from '../../ui/kit';

export function Dock({ dirty, busy, error, onUndo }: { dirty: boolean; busy: boolean; error: unknown; onUndo: () => void }) {
  const t = useT(office);
  useUnsaved(dirty);
  return (
    <div className={dirty ? 'of-dock on' : 'of-dock'}>
      <ErrorLine error={error} />
      <div>
        <p className="small muted" role="status">{t(dirty ? 'unsaved' : 'all_saved')}</p>
        {dirty && <Btn kind="line" disabled={busy} onClick={onUndo}>{t('cancel')}</Btn>}
        <Btn type="submit" busy={busy} disabled={!dirty}>{t('save')}</Btn>
      </div>
    </div>
  );
}
