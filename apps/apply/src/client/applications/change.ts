import { invalidate, useAction } from '../data';

/**
 * A change to an application. When it is refused, or its answer is lost on the way, the page
 * asks anew how things stand: somebody was faster, or it has arrived after all.
 */
export function useChange() {
  const { run, ...state } = useAction();
  const change = (fn: () => Promise<unknown>) => run(async () => {
    try {
      await fn();
    } catch (e) {
      invalidate();
      throw e;
    }
  });
  return { ...state, change };
}
