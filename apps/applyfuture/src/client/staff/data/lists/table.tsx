// What the tables of the desk have in common.
import type { MouseEvent } from 'react';
import { go } from '../../../router';

/** The name in a line of a table is the link; a press anywhere else in the line does the same, unless words are being selected. */
export const press = (to: string) => (e: MouseEvent) => {
  if ((e.target as Element).closest('a, button') || getSelection()?.toString()) return;
  e.ctrlKey || e.metaKey ? window.open(to) : void go(to);
};

/** Nothing stands in this cell; `says` is for who cannot see the dash. */
export const None = ({ says = '0' }: { says?: string }) => <><span className="muted" aria-hidden="true">–</span><span className="sr">{says}</span></>;
