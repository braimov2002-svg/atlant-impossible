// A list and the one that is open, for the pages and for the programmes of an institution. Wide screens show both
// side by side; on others the list comes first, and what is chosen opens in its place.
import { useEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { go, Link, setQuery } from '../../../router';
import { Icon } from '../../../ui/kit';

export interface Item {
  key: string;
  title: ReactNode;
  sub: ReactNode;
  to: string;
}

export function useTwo(split: boolean) {
  /** What is open puts this on its outermost element, which takes the focus (tabIndex -1): its keys work at once. */
  const pane = useRef<HTMLDivElement>(null);
  /** Opens another one; the keyboard goes on in it. `force`: what is typed over it has just been saved. */
  const choose = (to: string, force?: boolean) => {
    if (!split) return void go(to, { replace: true, force });
    const asked = new URLSearchParams(to.split('?')[1]);
    setQuery(Object.fromEntries(['view', 'source', 'program', 'fact'].map((k) => [k, asked.get(k)])));
    requestAnimationFrame(() => {
      const el = pane.current;
      if (!el) return;
      // One that asks for a certain fact has gone there already.
      if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
      if (el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' });
    });
  };
  return { pane, choose };
}

export function Two({ split, label, parts, open, choose, foot, name, children }: {
  split: boolean;
  /** What is listed. */
  label: string;
  parts: { title?: string; items: Item[] }[];
  open: string | undefined;
  choose: (to: string) => void;
  /** Below the list: what can be added to it. */
  foot?: ReactNode;
  /** What is open, for those who hear the page. */
  name?: string;
  children: ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const rows = [...list.current!.querySelectorAll<HTMLElement>('.di-row')];
    const next = rows[rows.indexOf(document.activeElement as HTMLElement) + step];
    if (!next || !rows.includes(document.activeElement as HTMLElement)) return;
    e.preventDefault();
    next.focus();
  };
  const press = (e: MouseEvent, to: string) => {
    // A new tab is the browser's own business.
    if (!split || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    choose(to);
  };
  // Whichever way it was opened, it can be seen in the list. Only the list moves, never the page.
  useEffect(() => {
    const row = list.current?.querySelector('[aria-current]')?.getBoundingClientRect();
    if (!row) return;
    const { top, bottom } = list.current!.getBoundingClientRect();
    const end = Math.min(bottom, innerHeight);
    if (row.top < top || row.bottom > end) list.current!.scrollTop += row.top - top - (end - top - row.height) / 2;
  }, [open, split]);

  const rows = (
    <div className="di-list" ref={list} onKeyDown={keys}>
      <nav aria-label={label}>
        {parts.map(({ title, items }, n) => items.length > 0 && (
          <div key={n}>
            {title && <h3 className="di-list-title">{title}</h3>}
            <ul className="rows">
              {items.map((x) => (
                <li key={x.key}>
                  <Link className="row di-row" to={x.to} aria-current={split && x.key === open ? 'true' : undefined} onClick={(e) => press(e, x.to)}>
                    <span className="row-main"><span className="row-title">{x.title}</span><span className="row-sub">{x.sub}</span></span>
                    {!split && <Icon name="caret-right" size={18} />}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      {foot && <div className="di-list-foot">{foot}</div>}
    </div>
  );
  const one = open !== undefined && <section className="di-pane" aria-label={name}>{children}</section>;
  return split ? <div className="di-two">{rows}{one}</div> : one || rows;
}
