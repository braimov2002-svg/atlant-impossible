// The bar that stays in reach at the foot of the window. How high it is differs with the language and the size of the text: it is
// measured, so that nothing that gets the focus, and no message, ends up behind it (css/choose.css, --ch-bar).
import type { ReactNode } from 'react';

const measured = (bar: HTMLElement | null) => {
  if (!bar) return;
  const root = document.documentElement;
  const seen = new ResizeObserver(() => root.style.setProperty('--ch-bar', `${Math.ceil(bar.offsetHeight)}px`));
  seen.observe(bar);
  // Firefox takes what is only half behind the bar for something in sight, and leaves it there.
  const clear = ({ target }: FocusEvent) => {
    if (!(target instanceof HTMLElement) || bar.contains(target) || !target.closest('#main') || !target.matches(':focus-visible')) return;
    const [it, edge] = [target.getBoundingClientRect(), bar.getBoundingClientRect()];
    if (it.top < edge.bottom && it.bottom > edge.top) target.scrollIntoView({ block: 'nearest' });
  };
  document.addEventListener('focusin', clear);
  return () => {
    document.removeEventListener('focusin', clear);
    seen.disconnect();
    root.style.removeProperty('--ch-bar');
  };
};
export const Bar = ({ label, end, children }: { label: string; /** At the end of a page, with its main button. */ end?: boolean; children: ReactNode }) => (
  <div ref={measured} className={`ch-bar ${end ? 'end' : ''}`} role="region" aria-label={label}>{children}</div>
);
