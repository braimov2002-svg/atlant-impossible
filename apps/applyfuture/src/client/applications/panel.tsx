// The frame of the page's one answer: what is happening, what to do, whose turn it is, how much time there is.
import type { ReactNode, RefObject } from 'react';
import type { AppDetail } from '../../shared/types';
import { useFmt, useT } from '../context';
import { applications } from '../i18n/applications';
import { CopyBtn } from '../ui/kit';
import { Route } from '../ui/line';
import { Tile } from '../ui/tile';
import type { Step } from './sure';
import { turnOf, useWhen } from './when';

/** What every state of the answer needs. */
export interface Frame {
  a: AppDetail;
  heading: RefObject<HTMLHeadingElement | null>;
  /** The line stands in the panel where there is no column for it. */
  line: boolean;
  ask: () => void;
  /** Asks before a step that cannot be taken back. */
  sure: (step: Step) => void;
}

export function Panel({ a, heading, line, title, text, quiet, bare, className = '', cover, children }: Omit<Frame, 'ask' | 'sure'> & {
  title: ReactNode;
  text?: ReactNode;
  /** An application that is over: no longer glazed. */
  quiet?: boolean;
  /** Its words say already whose turn it is and how much time there is. */
  bare?: boolean;
  className?: string;
  /** Lies over the panel. */
  cover?: ReactNode;
  children?: ReactNode;
}) {
  const t = useT(applications);
  const f = useFmt();
  const when = useWhen()(a);
  return (
    <section className={`panel ap-now ${quiet ? 'ap-ended' : 'brand'} ${className}`}>
      <div className="ap-in">
        {line && <Route line={a.line} shape="mini" />}
        <h2 className="answer" ref={heading} tabIndex={-1}>{title}</h2>
        {text && <p className="lead">{text}</p>}
        {children}
        {!bare && (
          <ul className="ap-strip">
            <li><b>{t(a.shut === 'closed' && !a.intakes.length ? 'w_closed' : `turn_${turnOf(a)}`)}</b><span>{f.status(a.status)}</span></li>
            {when && <li><b>{when.left || when.short}</b>{when.left && <span>{when.short}</span>}</li>}
            {a.number && <li><b className="ap-number"><span className="tab-num">{a.number}</span><CopyBtn text={a.number} label={`${t('app_number')}: ${t('copy')}`} /></b><span>{t('app_number')}</span></li>}
          </ul>
        )}
      </div>
      {cover}
    </section>
  );
}

/** A button that says what it does and, below that, with what. */
export const Two = ({ title, text }: { title: string; text: string }) => <span className="ap-two"><b>{title}</b><small>{text}</small></span>;

/** What `ap-head` is about: the programme and its start; with `uni`, at which university. */
export function Programme({ a, uni }: { a: AppDetail; uni?: boolean }) {
  const f = useFmt();
  const [name, ...rest] = [uni && a.university.name, f.text(a.program.name), f.term(a.term)].filter(Boolean);
  return <><Tile word={a.university.slug} size={56} /><span><b>{name}</b><span>{rest.join(', ')}</span></span></>;
}
