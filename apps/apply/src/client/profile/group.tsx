import type { ReactNode } from 'react';

/** A heading with what belongs to it: beside each other on a computer, one below the other on a phone. */
export function Group({ title, text, children }: { title: ReactNode; text?: ReactNode; children: ReactNode }) {
  return (
    <section className="pf-group">
      <div className="stack g8"><h2 className="h2">{title}</h2>{text && <p className="small muted">{text}</p>}</div>
      <div className="stack">{children}</div>
    </section>
  );
}
