import { useT } from '../../context';
import { common } from '../../i18n/common';
import { confirm } from '../../ui/float';

/** Asks before something typed is lost; answers whether it may go. */
export function useLeave() {
  const t = useT(common);
  return () => confirm({ title: t('unsaved'), text: t('unsaved_hint'), yes: t('leave'), no: t('stay'), danger: true });
}
