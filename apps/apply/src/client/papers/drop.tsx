import { useEffect, useRef, useState } from 'react';

/** Files dropped anywhere on the page: beside the right place the browser would open them instead. Says whether some are held over it. */
export function useDrop(take: (files: File[]) => void, sheet = false) {
  const [over, setOver] = useState(false);
  const latest = useRef(take);
  latest.current = take;
  useEffect(() => {
    const files = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    // What is dropped on an open sheet belongs to the sheet.
    const mine = () => sheet === !!document.querySelector('dialog[open]');
    const drag = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      setOver(mine());
    };
    const leave = (e: DragEvent) => !e.relatedTarget && setOver(false);
    const drop = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      setOver(false);
      if (mine()) latest.current([...e.dataTransfer!.files]);
    };
    const all = Object.entries({ dragover: drag, dragleave: leave, drop }) as [string, EventListener][];
    all.forEach(([on, fn]) => document.addEventListener(on, fn));
    return () => all.forEach(([on, fn]) => document.removeEventListener(on, fn));
  }, [sheet]);
  return over;
}
