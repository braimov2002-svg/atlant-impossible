import { useEffect, useRef } from 'react';

/** What is wrong with a field stands below it: on a small phone the sheet has to move until it can be read. */
export function useShowWrong(wrong: unknown) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (wrong) box.current!.querySelector('.field-error')?.scrollIntoView({ block: 'center' });
  }, [wrong]);
  return box;
}
