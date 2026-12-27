import type { Question } from '../../shared/profile';
import { useT } from '../context';
import { way } from '../i18n/way';
import { Sheet } from '../ui/float';
import { Btn } from '../ui/kit';
import { Ordinary } from './ordinary';
import type { MyWay } from './use';

/** Corrects one piece of what was understood. What is chosen counts at once; the button only closes. */
export default function Fix({ q, me, title, onClose }: { q: Question; me: MyWay; title: string; onClose: () => void }) {
  const t = useT(way);
  return <Sheet title={title} onClose={onClose} foot={<Btn full onClick={onClose}>{t('fix_done')}</Btn>}><Ordinary {...{ q, me }} /></Sheet>;
}
