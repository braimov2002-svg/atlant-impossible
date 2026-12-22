// The frame of signing up, signing in and everything around them: what to do on one side,
// on the other the wall of tiles, one for each university there is to choose from.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useFmt, useT } from '../context';
import { account } from '../i18n/account';
import { useCatalog } from '../matches';
import { Flag } from '../ui/kit';
import { Tile } from '../ui/tile';
import { useMedia } from '../ui/media';
import '../css/account.css';

export function Frame({ title, lead, children }: { title: string; lead?: ReactNode; children?: ReactNode }) {
  const head = useRef<HTMLHeadingElement>(null);
  const said = useRef(title);
  useEffect(() => {
    document.title = `${title} — Atlant Apply`;
    // The page has become its next one and the button pressed is gone: whoever listens or uses the keys goes on from the heading.
    if (said.current !== title && document.activeElement?.matches('body, #main')) head.current?.focus();
    said.current = title;
  }, [title]);
  return (
    <div className="ac">
      <div className="ac-main">
        <h1 className="answer ac-title" ref={head} tabIndex={-1}>{title}</h1>
        {lead && <p className="lead">{lead}</p>}
        {children}
      </div>
      <Wall />
    </div>
  );
}

/**
 * Decoration, except for the sign in it: that names the tile pointed at. The tiles are only
 * drawn, not glazed, until the list of universities has come; the form does not wait for it.
 */
function Wall() {
  const { data } = useCatalog();
  const wide = useMedia('(min-width: 720px)'); // as in account.css
  const t = useT(account);
  const f = useFmt();
  const [at, setAt] = useState(-1);
  const list = data?.universities ?? [];
  const u = list[at];
  return (
    <div className="ac-wall" aria-hidden="true" onPointerLeave={() => setAt(-1)} onPointerOver={(e) => setAt(Number((e.target as Element).closest<HTMLElement>('[data-at]')?.dataset.at ?? -1))}>
      {wide && list.length > 0 && (
        <p className="ac-sign">
          <b className="h2">{u ? u.name : t('wall', { n: list.length })}</b>
          <span>{u ? <><Flag country={u.country} /> {u.city}, {f.country(u.country)}</> : t('wall_in', { n: new Set(list.map((x) => x.country)).size })}</span>
        </p>
      )}
      {Array.from({ length: wide ? 80 : 12 }, (_, i) => (
        <span key={i} data-at={list.length ? i % list.length : -1}><Tile className="ac-tile" word={list[i % list.length]?.slug ?? String(i)} plain={!list.length} /></span>
      ))}
    </div>
  );
}
