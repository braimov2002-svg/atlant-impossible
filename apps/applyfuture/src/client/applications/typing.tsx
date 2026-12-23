// Everything a university's form asks for, to be copied line by line: by the student, or by our staff for a partner.
import { useState } from 'react';
import type { AppDetail } from '../../shared/types';
import { useT } from '../context';
import { typing } from '../i18n/typing';
import { address } from '../ui/address';
import { CopyBtn, Fold, Icon, Section } from '../ui/kit';
import { useMedia } from '../ui/media';
import { useDetails, type Line, type Whose } from './details';
import type { Ticks } from './ticks';
import '../css/typing.css';

export function Blank() {
  return <span className="ty-blank">{useT(typing)('not_filled')}</span>;
}

/** `bare`: under a heading that is there already. */
export function TypingPart({ a, who, ticks, bare }: { a: AppDetail; who: Whose; ticks?: Ticks; bare?: boolean }) {
  const t = useT(typing);
  const wide = useMedia('(min-width: 600px)');
  const groups = useDetails()(a, who);
  const all = groups.map((g) => `${g.title}\n${g.lines.map((l) => `${l.label}: ${l.values?.[0] ?? '—'}`).join('\n')}`).join('\n\n');
  const copy = (kind?: 'soft') => <CopyBtn text={all} kind={kind}>{t('copy_all')}</CopyBtn>;
  const list = (
    <>
      <p className="muted ty-hint">{t('typing_text')}</p>
      <div className="ty-forms">
        {groups.map((g) => (
          <section key={g.key}>
            <h3 className="h3">{g.title}</h3>
            <Lines list={g.lines} ticks={ticks} />
          </section>
        ))}
      </div>
    </>
  );
  if (bare) return <div className="ty-bare">{list}{copy('soft')}</div>;
  // Nobody fills in a long form on a phone, but somebody may be asked for one detail.
  return wide ? <Section title={t('typing')} action={copy()}>{list}</Section> : <Fold title={t('typing')}>{list}</Fold>;
}

/** Details to copy. What has been copied keeps a tick: a long form is easy to lose one's place in. `ticks`: they outlive the page. */
export function Lines({ list, ticks }: { list: Line[]; ticks?: Ticks }) {
  const t = useT(typing);
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const copy = (key: string, v: string, n: number) => {
    const mark = ticks ? `${key}/${n}` : `${key} ${v}`;
    const has = ticks ? ticks.has(mark) : done.has(mark);
    return <span key={v} onClick={() => (ticks ? ticks.tick(mark) : setDone(new Set([...done, mark])))}><CopyBtn text={v}>{address(v)}{has && <Icon name="check" size={16} />}<span className="sr">, {t('copy')}</span></CopyBtn></span>;
  };
  return (
    <dl className="ty-lines">
      {list.map(({ key, label, values }) => <div key={key}><dt>{label}</dt><dd>{values?.map((v, n) => copy(key, v, n))}{values?.length === 0 && <Blank />}</dd></div>)}
    </dl>
  );
}
