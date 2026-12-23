// A part of the card. On a computer all of them stand open, one below the other. On a phone that would be as long as fifteen
// screens: there each says in one line what is in it and opens by a press.
import { useRef, type ReactNode } from 'react';
import { useKept } from '../data';
import { Icon, Section } from '../ui/kit';
import { useMedia } from '../ui/media';

export const useNarrow = () => useMedia('(max-width: 599.98px)');

export function Part({ id, title, brief, children }: { id: string; title: string; brief: ReactNode; children: ReactNode }) {
  const narrow = useNarrow();
  // Whoever compares prices looks at them in the next programme too: what was opened stays open for this visit.
  const [open, setOpen] = useKept<string[]>('parts', []);
  const line = useRef<HTMLElement>(null);
  if (!narrow) return <Section id={id} title={title}>{children}</Section>;
  const is = open.includes(id);
  const turn = (now: boolean) => {
    if (now === is) return;
    setOpen((all) => (now ? [...all, id] : all.filter((x) => x !== id)));
    // Closed from the middle of a long part, its line would be somewhere above the window.
    if (!now) line.current?.scrollIntoView({ block: 'nearest' });
  };
  return (
    <details id={id} className="pg-fold" open={is} onToggle={(e) => turn(e.currentTarget.open)}>
      <summary ref={line}>
        <span className="pg-fold-line"><h2 className="h3">{title}</h2><span className="muted">{brief}</span></span>
        <Icon name="caret-down" size={20} />
      </summary>
      <div className="pg-fold-body">{children}</div>
    </details>
  );
}

/** Somebody is led to something that may lie in a closed part. */
export function unfold(el: Element | null | undefined) {
  for (let part = el?.closest('details'); part; part = part.parentElement?.closest('details')) part.open = true;
}
