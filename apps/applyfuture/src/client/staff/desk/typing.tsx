// For filling in the university's own form: how it wants the application, and every detail to copy.
import { useState } from 'react';
import { applicationFee } from '../../../shared/catalog';
import type { AppDetail, StudentDetail } from '../../../shared/types';
import { useFmt, useT } from '../../context';
import { desk } from '../../i18n/desk';
import { Origin } from '../../ui/checks';
import { CopyBtn, Facts, Fold, Icon, Section } from '../../ui/kit';
import { useMedia } from '../../ui/media';
import { address } from '../address';
import { useDetails, type Line } from './details';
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
  return (
    <Section title={t('how')}>
      <div className="stack g12">
        <Facts
          items={[
            [t('how_method'), x.method ? t(`m_${x.method}`) : unknown],
            [t('form'), x.apply_url && <Site url={x.apply_url} />],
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

export function TypingPart({ a, who }: { a: AppDetail; who: StudentDetail }) {
  const t = useT(desk);
  const wide = useMedia('(min-width: 600px)');
  const groups = useDetails()(a, who);
  const all = groups.map((g) => `${g.title}\n${g.lines.map((l) => `${l.label}: ${l.values?.[0] ?? '—'}`).join('\n')}`).join('\n\n');
  const list = (
    <>
      <p className="muted dk-hint">{t('typing_text')}</p>
      <div className="dk-forms">
        {groups.map((g) => (
          <section key={g.key}>
            <h3 className="h3">{g.title}</h3>
            <Lines list={g.lines} />
          </section>
        ))}
      </div>
    </>
  );
  // Nobody fills in a long form on a phone, but somebody may be asked for one detail.
  return wide ? <Section title={t('typing')} action={<CopyBtn text={all}>{t('copy_all')}</CopyBtn>}>{list}</Section> : <Fold title={t('typing')}>{list}</Fold>;
}

/** Details to copy. What has been copied keeps a tick: a long form is easy to lose one's place in. */
export function Lines({ list }: { list: Line[] }) {
  const t = useT(desk);
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const copy = (key: string, v: string) => {
    const mark = `${key} ${v}`;
    return <span key={v} onClick={() => setDone(new Set([...done, mark]))}><CopyBtn text={v}>{address(v)}{done.has(mark) && <Icon name="check" size={16} />}<span className="sr">, {t('copy')}</span></CopyBtn></span>;
  };
  return (
    <dl className="dk-lines">
      {list.map(({ key, label, values }) => <div key={key}><dt>{label}</dt><dd>{values?.map((v) => copy(key, v))}{values?.length === 0 && <span className="dk-blank">{t('not_filled')}</span>}</dd></div>)}
    </dl>
  );
}
