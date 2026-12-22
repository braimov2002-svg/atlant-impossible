// Answers are kept by themselves: a moment after the last key, on leaving a field, when the app
// is put away, and again once the internet is back. Only what was changed is sent, so two open
// windows do not undo each other. What has not arrived yet lives in memory only: a passport
// number has no place on the device.
import { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { tashkentToday } from '../../shared/dates';
import { cleanProfile, completeness, profileProblems, type Family, type Goals, type Person, type ProblemCode, type Profile, type School, type Uni } from '../../shared/profile';
import type { ProfileInfo } from '../../shared/types';
import { api, ApiError } from '../api';
import { useApp, useMe, useT } from '../context';
import { invalidate, put } from '../data';
import { common } from '../i18n/common';
import { useGuard, useRoute } from '../router';
import { sectionOf, SECTIONS, type Section } from '../sections';
import { confirm } from '../ui/float';
import { hasCyrillic } from './latin';

export interface Changes {
  person?: Partial<Person>;
  family?: Partial<Family>;
  school?: Partial<School>;
  /** null: never studied at a university. */
  uni?: Partial<Uni> | null;
  goals?: Partial<Goals>;
  no_certs?: boolean;
}
interface State {
  who: number;
  /** Not sent yet, and on its way. */
  waiting: Changes;
  going: Changes;
  error: unknown;
  /** Something was kept since the page was opened. */
  kept: boolean;
  /** The question that is being answered, and what stood there before. */
  typing: { at: string; was: unknown } | null;
  /** A certificate half written in its sheet: only the button there sends it. */
  sheet: boolean;
}
const fresh = (who: number): State => ({ who, waiting: {}, going: {}, error: null, kept: false, typing: null, sheet: false });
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
  for (const k of ['person', 'family', 'school', 'uni', 'goals'] as const) if (a[k] && b[k]) out[k] = { ...a[k], ...b[k] };
  return out;
};

let timer: ReturnType<typeof setTimeout> | undefined;
let work: Promise<boolean> | null = null;
let tries = 0;
/** The name of the account follows the passport: the app reads it again. */
let renamed = () => {};

/** Sends what is waiting; answers whether everything has arrived. */
export function save(): Promise<boolean> {
  clearTimeout(timer);
  if (work) return work.then((fine) => fine && save());
  if (!any(state.waiting)) return Promise.resolve(true);
  const { who, waiting } = state;
  set({ waiting: {}, going: waiting });
  work = (async () => {
    try {
      const info = await api<ProfileInfo>('PATCH', '/profile', waiting);
      tries = 0;
      if (state.who !== who) return true;
      put('/profile', info);
      set({ going: {}, error: null, kept: true });
      invalidate('/applications');
      if (waiting.person) renamed();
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
/** A new answer: shown at once, sent when the typing stops. */
export function tell(change: Changes) {
  set({ waiting: merge(state.waiting, change) });
  clearTimeout(timer);
  timer = setTimeout(save, 800);
}
const drop = () => {
  clearTimeout(timer);
  set(fresh(state.who));
};
/** Until the field is left half an answer is no mistake. */
export const typing = (now: State['typing']) => {
  if (now !== state.typing) set({ typing: now });
};
export const writing = (sheet: boolean) => {
  if (sheet !== state.sheet) set({ sheet });
};

/** Set by links between the parts of the profile: there the text is still in memory, nothing is lost. */
let hop = false;
let pressed = false;
export const stay = (press?: unknown) => {
  hop = true;
  pressed = !!press;
  setTimeout(() => (hop = false));
};
/** The head of a page of the profile: whoever pressed a link to it goes on here, also with the keyboard. */
export function useHead<T extends HTMLElement>() {
  const head = useRef<T>(null);
  useEffect(() => {
    if (pressed) head.current?.focus({ preventScroll: true });
    pressed = false;
  }, []);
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
}
const Ctx = createContext<Draft>(null as never);
export const useDraft = () => useContext(Ctx);

/** A master's or a PhD builds on a university. */
export const needsUni = (g: Goals) => g.level === 'master' || g.level === 'phd';
/** What the server counts as missing, and what the wish for Korea or a master's adds to it; in the order of the forms. */
function missing(p: Profile) {
  const { goals, family, uni } = p;
  const out = completeness(p).missing;
  const at = out.findIndex((path) => path.startsWith('uni.') && path !== 'uni.name');
  if (needsUni(goals) && !uni?.degree) out.splice(at < 0 ? out.length : at, 0, 'uni.degree');
  if (goals.countries.includes('KR')) out.push(...(['father_name', 'mother_name'] as const).filter((k) => !family[k]).map((k) => `family.${k}`));
  return out;
}
function problemsOf(p: Profile) {
  const out = profileProblems(p);
  const year = Number(tashkentToday().slice(0, 4));
  for (const k of ['school', 'uni'] as const) {
    const s = p[k];
    // Finished in a year that has not come yet, or still studying after the last one.
    if (s?.end_year && ((s.finished && s.end_year > year) || (s.finished === false && s.end_year < year))) out[`${k}.end_year`] ??= 'year';
  }
  // Parents stand in the forms as in their passports too.
  for (const k of ['father_name', 'mother_name'] as const) if (hasCyrillic(p.family[k])) out[`family.${k}`] = 'latin';
  return out;
}

export function DraftBox({ info, children }: { info: ProfileInfo; children: ReactNode }) {
  const { id } = useMe();
  const { reload } = useApp();
  const now = useSyncExternalStore(watch, () => state);
  const mine = useMemo(() => (now.who === id ? now : fresh(id)), [now, id]);
  useEffect(() => {
    set(state.who === id ? { kept: false } : fresh(id));
    renamed = () => void reload();
    void save();
    const away = () => document.hidden && void save();
    const back = () => void save();
    document.addEventListener('visibilitychange', away);
    window.addEventListener('online', back);
    return () => {
      document.removeEventListener('visibilitychange', away);
      window.removeEventListener('online', back);
    };
  }, [id, reload]);

  const { waiting, going, error, kept, typing: open, sheet } = mine;
  const p = useMemo(() => cleanProfile(merge(going, waiting), info.profile), [going, waiting, info.profile]);
  const sure = useMemo(() => {
    if (!open || !problemsOf(p)[open.at]) return p;
    const [part, key] = open.at.split('.') as ['person', 'surname'];
    return { ...p, [part]: { ...p[part], [key]: open.was } } as Profile;
  }, [p, open]);
  const busy = any(waiting) || any(going);
  useLeaving(busy, sheet);
  const draft = useMemo<Draft>(() => {
    const problems = problemsOf(sure);
    const paths = missing(sure);
    const of = (list: string[], s: Section) => list.filter((path) => sectionOf(path) === s);
    const left = Object.fromEntries(SECTIONS.map((s) => [s, { open: of(paths, s), wrong: of(Object.keys(problems), s) }])) as Draft['left'];
    return { p, sure, problems, left, state: error ? 'failed' : busy ? 'saving' : kept ? 'saved' : 'calm', error };
  }, [p, sure, error, busy, kept]);
  return <Ctx.Provider value={draft}>{children}</Ctx.Provider>;
}

/** Nobody leaves the profile while something has not arrived: it is sent first, and only if that fails is the person asked. Half a certificate is never sent. */
function useLeaving(busy: boolean, sheet: boolean) {
  const t = useT(common);
  const { path } = useRoute();
  const ask = useMemo(
    () => async () => {
      // «Back» has already changed the address, a press on a link has not.
      const inside = hop || (location.pathname !== path && location.pathname.startsWith('/profile'));
      // On a slow connection nobody is kept waiting for longer than this.
      const safe = inside || (await Promise.race([save(), new Promise<boolean>((late) => setTimeout(late, 4000, false))]));
      if (safe && !sheet) return true;
      if (!(await confirm({ title: t('unsaved'), text: t('unsaved_hint'), yes: t('leave'), no: t('stay'), danger: true }))) return false;
      if (!safe) drop();
      return true;
    },
    [t, path, sheet],
  );
  useGuard(busy || sheet ? ask : null);
}
