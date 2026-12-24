// Answers are kept by themselves: a moment after the last key, on leaving a field, when the app
// is put away, and again once the internet is back. Only what was changed is sent, so two open
// windows do not undo each other. What has not arrived yet lives in memory only: a passport
// number has no place on the device. The questionnaire asks with the same fields; what a guest
// answers there stays on the device, and has arrived as soon as it is said.
import { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { cleanProfile, completeness, profileProblems, type Cert, type Extra, type Family, type Goals, type Person, type ProblemCode, type Profile, type School, type Uni } from '../../shared/profile';
import type { ProfileInfo } from '../../shared/types';
import { api, ApiError } from '../api';
import { useApp } from '../context';
import { invalidate, put } from '../data';
import { useGiven } from '../given';
import type { Answers } from '../guest';
import { usePerson } from '../matches';
import { useGuard, useRoute } from '../router';
import { sectionOf, SECTIONS, type Section } from '../sections';
import { mayLose } from '../ui/float';

export interface Changes {
  person?: Partial<Person>;
  family?: Partial<Family>;
  school?: Partial<School>;
  /** null: never studied at a university. */
  uni?: Partial<Uni> | null;
  goals?: Partial<Goals>;
  extra?: Partial<Extra>;
  certs?: Cert[];
  no_certs?: boolean;
}
interface State {
  /** The student who writes; for our staff the student they write for, as a negative number; 0 is a guest. */
  who: number;
  /** Not sent yet, and on its way. */
  waiting: Changes;
  going: Changes;
  error: unknown;
  /** Something was kept since the page was opened. */
  kept: boolean;
  /** The question that is being answered, and what stood there before. */
  typing: { at: string; was: unknown } | null;
}
const fresh = (who: number): State => ({ who, waiting: {}, going: {}, error: null, kept: false, typing: null });
let state = fresh(0);
const watchers = new Set<() => void>();
const watch = (fn: () => void) => {
  watchers.add(fn);
  return () => void watchers.delete(fn);
};
const set = (change: Partial<State>) => {
  state = { ...state, ...change };
  watchers.forEach((fn) => fn());
};
const any = (c: Changes) => Object.keys(c).length > 0;
const merge = (a: Changes, b: Changes): Changes => {
  const out: Record<string, unknown> = { ...a, ...b };
  for (const k of ['person', 'family', 'school', 'uni', 'goals', 'extra'] as const) if (a[k] && b[k]) out[k] = { ...a[k], ...b[k] };
  return out;
};

let timer: ReturnType<typeof setTimeout> | undefined;
let work: Promise<boolean> | null = null;
let tries = 0;
/** Takes the answers to where they belong; the page that is open says how. */
let send: (change: Changes) => Promise<void> = async () => {};

/** Sends what is waiting; answers whether everything has arrived. */
export function save(): Promise<boolean> {
  clearTimeout(timer);
  if (work) return work.then((fine) => fine && save());
  if (!any(state.waiting)) return Promise.resolve(true);
  const { who, waiting } = state;
  set({ waiting: {}, going: waiting });
  work = (async () => {
    try {
      await send(waiting);
      tries = 0;
      if (state.who === who) set({ going: {}, error: null, kept: true });
      return true;
    } catch (error) {
      // Dropped meanwhile, or somebody else has signed in.
      if (state.going !== waiting) return false;
      set({ waiting: merge(waiting, state.waiting), going: {}, error });
      if ((error as ApiError).status !== 401) timer = setTimeout(save, [2, 5, 15, 30][Math.min(tries++, 3)] * 1000);
      return false;
    } finally {
      work = null;
    }
  })();
  return work;
}
/** A new answer: shown at once, sent when the typing stops. The device needs no such patience. */
export function tell(change: Changes) {
  set({ waiting: merge(state.waiting, change) });
  clearTimeout(timer);
  if (state.who) timer = setTimeout(save, 800);
  else void save();
}
/** For what is changed with a button of its own: it arrives now or not at all. */
export async function tellNow(change: Changes) {
  await save();
  await send(change);
  set({ kept: true });
}
export const drop = () => {
  clearTimeout(timer);
  set(fresh(state.who));
};
/** Until the field is left half an answer is no mistake. */
export const typing = (now: State['typing']) => {
  if (now !== state.typing) set({ typing: now });
};

/** Set by links between the parts of the profile and the steps of the questionnaire: there the text is still in memory, nothing is lost. */
let hop = false;
let pressed = false;
export const stay = (press?: unknown) => {
  hop = true;
  pressed = !!press;
  setTimeout(() => (hop = false));
};
/** The head of a part or a step: whoever pressed a link to it goes on here, also with the keyboard. */
export function useArrival<T extends HTMLElement>(at?: string) {
  const head = useRef<T>(null);
  useEffect(() => {
    // Whoever is in a field already is left there: what they type would go nowhere.
    if (pressed && !document.activeElement?.matches('input, select, textarea')) head.current?.focus({ preventScroll: true });
    pressed = false;
  }, [at]);
  return head;
}

export interface Draft {
  /** The profile with everything that is typed here, arrived or not. */
  p: Profile;
  /** The same, but with the old answer where a new one is only half typed: this is what is counted. */
  sure: Profile;
  problems: Record<string, ProblemCode>;
  /** By part, as paths: questions without an answer, and answers that cannot be right. */
  left: Record<Section, { open: string[]; wrong: string[] }>;
  state: 'calm' | 'saving' | 'saved' | 'failed';
  error: unknown;
  /** Whose profile it is when one of our staff fills it in. */
  student?: number;
  /** Nobody has signed in, or our staff try the questions out: the answers stay on this device. */
  guest: boolean;
}
const Ctx = createContext<Draft>(null as never);
export const useDraft = () => useContext(Ctx);

export function DraftBox({ info, student, children }: { info: Pick<ProfileInfo, 'profile'>; /** Only for our staff. */ student?: number; children: ReactNode }) {
  const { user, reload } = useApp();
  const { tell: keep } = usePerson();
  // In the preview our staff answer like a visitor: nothing of it belongs to anybody's profile.
  const here = !!useGiven();
  const id = student ? -student : here ? 0 : (user?.id ?? 0);
  const now = useSyncExternalStore(watch, () => state);
  const mine = useMemo(() => (now.who === id ? now : fresh(id)), [now, id]);
  useEffect(() => {
    set(state.who === id ? { kept: false } : fresh(id));
    send = async (change) => {
      if (student) {
        const info = await api<ProfileInfo>('PATCH', `/staff/students/${student}/profile`, change);
        put<ProfileInfo>(`/staff/students/${student}`, (old) => ({ ...old, ...info }));
        invalidate('/applications', ...(change.person ? ['/staff/students'] : []));
      } else {
        await keep(change as Answers);
        // The name of the account follows the passport: the app reads it again.
        if (id && change.person) void reload();
      }
    };
    void save();
    const away = () => document.hidden && void save();
    const back = () => void save();
    document.addEventListener('visibilitychange', away);
    window.addEventListener('online', back);
    return () => {
      document.removeEventListener('visibilitychange', away);
      window.removeEventListener('online', back);
    };
  }, [id, student, keep, reload]);

  // Signed in again over the page: what had no session to go with goes now.
  useEffect(() => {
    if (state.who === id && state.error) void save();
  }, [user, id]);

  const { waiting, going, error, kept, typing: open } = mine;
  const p = useMemo(() => cleanProfile(merge(going, waiting), info.profile), [going, waiting, info.profile]);
  const sure = useMemo(() => {
    if (!open || !profileProblems(p)[open.at]) return p;
    const [part, key] = open.at.split('.') as ['person', 'surname'];
    return { ...p, [part]: { ...p[part], [key]: open.was } } as Profile;
  }, [p, open]);
  const busy = any(waiting) || any(going);
  useLeaving(busy);
  const draft = useMemo<Draft>(() => {
    const problems = profileProblems(sure);
    const { missing } = completeness(sure);
    const of = (list: string[], s: Section) => list.filter((path) => sectionOf(path) === s);
    const left = Object.fromEntries(SECTIONS.map((s) => [s, { open: of(missing, s), wrong: of(Object.keys(problems), s) }])) as Draft['left'];
    return { p, sure, problems, left, state: error ? 'failed' : busy ? 'saving' : kept ? 'saved' : 'calm', error, student, guest: !id };
  }, [p, sure, error, busy, kept, student, id]);
  return <Ctx.Provider value={draft}>{children}</Ctx.Provider>;
}

const HERE = /^\/(profile|study\/answers)(\/|$)/;
const address = () => location.pathname + location.search;
/** Nobody leaves the questions while something has not arrived: it is sent first, and only if that fails is the person asked. */
function useLeaving(busy: boolean) {
  useRoute(); // draws again with every new address
  const was = useRef('');
  useEffect(() => {
    was.current = address();
  });
  const ask = useMemo(
    () => async () => {
      // «Back» has already changed the address, a press on a link has not.
      const inside = hop || (address() !== was.current && HERE.test(location.pathname));
      // On a slow connection nobody is kept waiting for longer than this.
      const safe = inside || (await Promise.race([save(), new Promise<boolean>((late) => setTimeout(late, 4000, false))]));
      if (safe) return true;
      if (!(await mayLose())) return false;
      drop();
      return true;
    },
    [],
  );
  useGuard(busy ? ask : null);
}
