import { useEffect, useRef } from 'react';

/**
 * With the answer the button that was pressed is gone. The cursor then goes to what stands in its place
 * now, not to the top of the page: a list can be worked through with the keyboard.
 * Call the result with the number of the line when its sheet opens.
 */
export function useNext(open: boolean, selector: string) {
  const at = useRef(-1);
  useEffect(() => {
    if (open || at.current < 0) return;
    if (document.activeElement === document.body) [...document.querySelectorAll<HTMLElement>(selector)].slice(0, at.current + 1).at(-1)?.focus({ preventScroll: true });
    at.current = -1;
  }, [open, selector]);
  return (line: number) => void (at.current = line);
}
