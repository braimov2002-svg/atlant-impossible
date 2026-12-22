// For filling in the university's own form: how it wants the application, and every detail to copy.
import { useState } from 'react';
import type { AppDetail, StudentDetail } from '../../../shared/types';
import { useFmt, useT } from '../../context';
import { desk } from '../../i18n/desk';
import { places } from '../../i18n/places';
import { Words } from '../../places/facts';
import { CopyBtn, Facts, Fold, Icon, Section } from '../../ui/kit';
import { useMedia } from '../../ui/media';
import { useDetails, type Line } from './details';
import { hostOf } from './letters';
import { useItemName } from './papers';

export function HowPart({ a, who }: { a: AppDetail; who: StudentDetail | undefined }) {
  const t = useT(desk);
  const p = useT(places);
  const f = useFmt();
  const name = useItemName(who?.documents);
  const { full_program: x } = a;
  const unknown = <span className="muted">{t('unknown')}</span>;
  const originals = a.items.filter((i) => i.original).map(name);
  const after = a.items.some((i) => i.after);
  return (
    <Section title={t('how')}>
      <div className="stack g12">
        <Facts
          items={[
            [p('method'), x.method ? t(`m_${x.method}`) : unknown],
            [t('form'), x.apply_url && <a className="link" href={x.apply_url} target="_blank" rel="noreferrer">{hostOf(x.apply_url)}</a>],
            [p('fee'), !x.fee ? unknown : x.fee.amount ? f.money(x.fee.amount, x.fee.currency) : p('none_free')],
            [p('originals'), originals.length ? <>{t('originals_send')}<br /><small>{originals.join(', ')}</small></> : after ? t('originals_after') : x.docs.length ? p('originals_no') : unknown],
            [p('interview'), x.interview ? p(`i_${x.interview}`) : unknown],
            [t('d_to_major'), a.major],
            [t('student_note'), a.student_note],
          ]}
        />
        {x.notes && <Words title={t('uni_notes')} text={f.text(x.notes)} />}
      </div>
    </Section>
  );
}

export function TypingPart({ a, who }: { a: AppDetail; who: StudentDetail }) {
  const t = useT(desk);
  const wide = useMedia('(min-width: 740px)');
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
    return <span key={v} onClick={() => setDone(new Set([...done, mark]))}><CopyBtn text={v}>{v}{done.has(mark) && <Icon name="check" size={16} />}<span className="sr">, {t('copy')}</span></CopyBtn></span>;
  };
  return (
    <dl className="dk-lines">
      {list.map(({ key, label, values }) => <div key={key}><dt>{label}</dt><dd>{values?.map((v) => copy(key, v))}{values?.length === 0 && <span className="dk-blank">{t('not_filled')}</span>}</dd></div>)}
    </dl>
  );
}
