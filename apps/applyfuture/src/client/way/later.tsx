// A part of the page whose code comes later. Without a connection it says so in its own place and can be tried again:
// everything around it, the result above all, stays as it is. (React's lazy() would take the whole page along.)
import { useEffect, useState, type ComponentType } from 'react';
import { ApiError } from '../api';
import { useT } from '../context';
import { common } from '../i18n/common';
import { Btn, ErrorLine, Skeleton } from '../ui/kit';

/** Loads once. What has failed is asked for anew the next time. */
export function once<T>(load: () => Promise<T>): { now: () => T | undefined; get: () => Promise<T> } {
  let there: T | undefined;
  let on: Promise<T> | null = null;
  return {
    now: () => there,
    get: () => (on ??= load().then((x) => (there = x), (e: unknown) => { on = null; throw e; })),
  };
}

/** `ready` fetches it ahead of time: whoever loses the connection later still has it. */
export function later<P extends object>(load: () => Promise<ComponentType<P>>) {
  const code = once(load);
  function Later(props: P) {
    const c = useT(common);
    const [View, setView] = useState<ComponentType<P> | undefined>(code.now);
    const [failed, setFailed] = useState(false);
    const [nth, setNth] = useState(0);
    useEffect(() => {
      if (View) return;
      let here = true;
      const again = () => setNth((n) => n + 1);
      setFailed(false);
      code.get().then((x) => here && setView(() => x), () => here && setFailed(true));
      window.addEventListener('online', again);
      return () => {
        here = false;
        window.removeEventListener('online', again);
      };
    }, [nth, View]);
    if (View) return <View {...props} />;
    if (!failed) return <Skeleton lines={3} />;
    return <div className="wy-failed"><ErrorLine error={new ApiError('network', 0)} /><Btn kind="line" icon="arrow-clockwise" onClick={() => setNth((n) => n + 1)}>{c('retry')}</Btn></div>;
  }
  return Object.assign(Later, { ready: () => void code.get().catch(() => undefined) });
}
