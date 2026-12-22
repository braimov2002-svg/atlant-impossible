// The headings of a long page, to go to one of them at once.
import { useEffect, useState, type MouseEvent } from 'react';
import { useT } from '../context';
import { program as words } from '../i18n/program';

export interface Part { id: string; label: string }
/** On a computer it stays in sight and shows where one is. */
export function Jump({ parts }: { parts: Part[] }) {
  const t = useT(words);
  const [at, setAt] = useState('');
  const ids = parts.map((p) => p.id).join();
  useEffect(() => {
    // The part that crosses a line in the upper third of the window is the one being read.
    const eye = new IntersectionObserver((all) => all.forEach((e) => e.isIntersecting && setAt(e.target.id)), { rootMargin: '-25% 0px -74% 0px' });
    for (const id of ids.split(',')) {
      const el = document.getElementById(id);
      if (el) eye.observe(el);
    }
    return () => eye.disconnect();
  }, [ids]);
  /** Not left to the browser: an address with a # would count as another page on the way back. */
  const press = (e: MouseEvent, id: string) => {
    e.preventDefault();
    const part = document.getElementById(id);
    const head = part?.querySelector<HTMLElement>('h2');
    if (!part || !head) return;
    part.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    head.tabIndex = -1;
    head.focus({ preventScroll: true });
  };
  return (
    <nav className="pg-jump" aria-label={t('jump')}>
      <ul>{parts.map((p) => <li key={p.id}><a href={`#${p.id}`} aria-current={at === p.id ? 'location' : undefined} onClick={(e) => press(e, p.id)}>{p.label}</a></li>)}</ul>
    </nav>
  );
}
