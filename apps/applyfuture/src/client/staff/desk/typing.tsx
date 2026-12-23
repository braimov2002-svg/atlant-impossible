// For handing the application in: how the university wants it. Every detail to copy into its form: applications/typing.tsx.
import { applicationFee } from '../../../shared/catalog';
import { senderOf } from '../../../shared/status';
import type { AppDetail, StudentDetail } from '../../../shared/types';
import { useFmt, useT } from '../../context';
import { desk } from '../../i18n/desk';
import { Origin } from '../../ui/checks';
import { Facts, Fold, Section } from '../../ui/kit';
import { Site } from './letters';
import { useItemName } from './papers';
import type { Stand } from './stand';

/** Longer words open on a press. */
const LONG = 280;
/** What is written in the catalog today comes before what was kept with the application: only that can name its page. */
export function HowPart({ a, who, stand }: { a: AppDetail; who: StudentDetail | undefined; stand: Stand | null | undefined }) {
  const t = useT(desk);
  const f = useFmt();
  const name = useItemName(who?.documents);
  const x = stand?.found.program ?? a.full_program;
  const sources = stand?.found.university.sources;
  const fee = applicationFee(x);
  const unknown = <span className="muted">{t('unknown')}</span>;
  const originals = a.items.filter((i) => i.original).map(name);
  const after = a.items.some((i) => i.after);
  const notes = f.text(x.notes);
  // Its page tells everybody else how to apply; a partner takes ours the way we agreed with it (next.tsx).
  const agreed = senderOf(a.university.submit) === 'us' && x.method !== 'email' && x.method !== 'post';
  return (
    <Section title={t('how')}>
      <div className="stack g12">
        <Facts
          items={[
            [t('how_method'), !agreed && (x.method ? t(`m_${x.method}`) : unknown)],
            [t('form'), !agreed && x.apply_url && <Site url={x.apply_url} />],
            [t('how_fee'), !fee ? unknown : <>{fee.amount ? f.money(fee.amount, fee.currency) : t('how_free')}{sources && <><br /><Origin proof={fee.proof} sources={sources} /></>}</>],
            [t('how_originals'), originals.length ? <>{t('originals_send')}<br /><small>{originals.join(', ')}</small></> : after ? t('originals_after') : x.docs.length ? t('originals_no') : unknown],
            [t('how_interview'), x.interview ? t(`interview_${x.interview}`) : unknown],
            [t('how_source'), sources && <Origin proof={x.checked} sources={sources} />],
            [t('d_to_major'), a.major],
            [t('student_note'), a.student_note],
          ]}
        />
        {notes && (notes.length > LONG ? <Fold title={t('uni_notes')}><p className="prose">{notes}</p></Fold> : <div className="prose"><p><b>{t('uni_notes')}</b></p><p>{notes}</p></div>)}
      </div>
    </Section>
  );
}
