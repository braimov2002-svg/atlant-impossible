// The state of the editor: what was read, what is on the screen, and how the one replaces the other.
import { useEffect, useMemo, useRef, useState } from 'react';
import { checkUniversity, type University } from '../../../shared/catalog';
import { tashkentToday } from '../../../shared/dates';
import { api, ApiError } from '../../api';
import { useMe, useT } from '../../context';
import { put, useAction } from '../../data';
import { unis } from '../../i18n/universities';
import { go, setQuery, useRoute } from '../../router';
import { confirm, toast, useUnsaved } from '../../ui/float';
import { fileOf, refresh, type UniFile } from './check';
import { newProgram, newUniversity, same, tidy, type Draft, type Held, type Part } from './draft';
import { reach } from './fields';
import type { UniLine } from './list';
import { merge } from './merge';
import { openFor, partOf, useSay } from './say';

const CALM = { touched: [] as string[], tried: false, held: {} as Record<string, Held> };
/** Two fields that make sense only together speak up when either is left. */
const together = (path: string) => path.replace(/(\.intakes\[\d+\])\..*$/, '$1').replace(/\.tests_required$/, '.tests');
const without = (list: string[], path: string) => list.filter((x) => !x.startsWith(`${path}[`));
const partIn = (x: string | null, programs: number): Part => (x === 'sources' ? x : Number(x) >= 1 && Number(x) <= programs ? Math.trunc(Number(x)) - 1 : 'general');

/** `file` is null for a university that is not in the list yet. */
export function useEditing(file: UniFile | null) {
  const t = useT(unis);
  const me = useMe();
  const say = useSay();
  const act = useAction();
  const { query } = useRoute();

  /** As it was read or last saved. */
  const [was, setWas] = useState(() => tidy(file ? file.data : newUniversity(query.get('name') ?? '', query.get('country') ?? '')));
  const [u, setU] = useState(was);
  const mine = useMemo(() => tidy(u), [u]);
  const [told, setTold] = useState(CALM);
  const [open, setOpen] = useState<string[]>([]);
  /** Changes when the form is filled from outside: its fields forget what was being typed. */
  const [rev, setRev] = useState(0);
  const dirty = !same(mine, was) || Object.keys(told.held).length > 0;
  /** What the server found wrong, as long as it is still this document. */
  const [refused, setRefused] = useState<{ doc: University; list: string[] } | null>(null);
  const [taken, setTaken] = useState<string | null>(null);

  const problems = useMemo(() => {
    const raw = checkUniversity(mine).filter((x) => mine.name || !x.startsWith('slug: '));
    const found = [...new Set([...raw, ...(refused && same(refused.doc, mine) ? refused.list : [])])].map((x) => say.problem(x, mine));
    const at = (path: string, text: string) => ({ ...say.problem(`${path}: missing`, mine), text });
    if (taken === mine.slug) found.push(at('slug', t('e_slug_taken')));
    for (const [path, why] of Object.entries(told.held)) found.push(at(path, t(why)));
    const order = (path: string) => ['general', 'sources', ...mine.programs.keys()].indexOf(partOf(path));
    return found.sort((a, b) => order(a.path) - order(b.path));
  }, [mine, refused, taken, told.held, say, t]);

  // --- the parts of the page ----------------------------------------------

  const part = partIn(query.get('part'), u.programs.length);
  const top = useRef<HTMLDivElement>(null);
  const turn = (x: Part) => setQuery({ part: x === 'general' ? null : x === 'sources' ? x : String(x + 1) });
  const toTop = () => {
    window.scrollTo(0, 0);
    top.current?.focus({ preventScroll: true });
  };
  const show = (x: Part) => {
    turn(x);
    toTop();
  };
  useEffect(() => {
    // With nothing left to save, the button that was pressed is gone.
    if (dirty) return () => void (document.activeElement === document.body && top.current?.focus({ preventScroll: true }));
  }, [dirty]);
  const [goal, setGoal] = useState<string | null>(null);
  /** Opens whatever hides the field at `path` and puts the cursor into it. */
  const lead = (path: string) => {
    turn(partOf(path));
    setOpen((x) => [...new Set([...x, ...openFor(path)])]);
    setGoal(path);
  };
  useEffect(() => {
    if (goal === null || partOf(goal) !== part) return;
    reach(goal);
    setGoal(null);
  }, [goal, part]);

  const flip: Draft['flip'] = (id, on) => setOpen((x) => (on ?? !x.includes(id) ? [...x.filter((y) => y !== id), id] : x.filter((y) => y !== id)));
  const draft: Draft = {
    u, fresh: !file, set: setU, problems, open, flip,
    errorAt: (path) => problems.find((x) => x.path === path && (told.tried || told.held[path] || told.touched.includes(together(path))))?.text,
    left: (path) => setTold((x) => (x.touched.includes(together(path)) ? x : { ...x, touched: [...x.touched, together(path)] })),
    hold: (path, why) =>
      setTold((x) => {
        if ((x.held[path] ?? null) === why) return x;
        const { [path]: _, ...held } = x.held;
        return { ...x, held: why ? { ...held, [path]: why } : held };
      }),
    cut: (path) => {
      setOpen((x) => without(x, path));
      setTold((x) => ({ ...x, touched: without(x.touched, path), held: Object.fromEntries(Object.entries(x.held).filter(([k]) => !k.startsWith(`${path}[`))) }));
      if (path === 'programs') setRev((n) => n + 1);
      // The button that was pressed is gone with its line.
      setTimeout(() => document.querySelector<HTMLElement>(`[data-at="${path}"] :is(select, button)`)?.focus({ preventScroll: true }));
    },
  };
  const addProgram = () => {
    setU((d) => ({ ...d, programs: [...d.programs, newProgram()] }));
    flip('about', true);
    show(u.programs.length);
  };

  // --- what somebody else has saved meanwhile -------------------------------

  const [clash, setClash] = useState<{ was: University; mine: University; now: UniFile } | null>(null);
  /** Fills the form anew. */
  const fill = (doc: University, base = doc) => {
    setWas(base);
    setU(doc);
    setTold(CALM);
    setOpen((x) => x.filter((y) => !y.includes('[')));
    setRev((n) => n + 1);
  };
  const theirs = useMemo(() => file && tidy(file.data), [file]);
  const changed = !!theirs && !same(theirs, was) && say.changes(was, theirs).length > 0;
  useEffect(() => {
    if (!theirs || same(theirs, was)) return;
    if (changed && !dirty) return fill(theirs);
    // Only the day of the check, or the very same change: nothing to ask about.
    if (changed && !same(theirs, mine)) return;
    setWas(theirs);
    setU((d) => ({ ...d, checked_at: theirs.checked_at, checked_by: theirs.checked_by }));
  }, [theirs]);

  /** Both of us: theirs, and over it what was changed here. */
  const rebase = () => {
    const base = tidy(clash!.now.data);
    const doc = merge(clash!.was, clash!.mine, base);
    fill(doc, base);
    return { doc, base };
  };
  const closeClash = () => {
    rebase();
    act.clear();
    setClash(null);
  };

  // --- saving -------------------------------------------------------------

  const [review, setReview] = useState(false);
  const [compared, setCompared] = useState(false);
  /** Pressed; decided once the field that was being typed in has been left. */
  const [want, setWant] = useState(false);
  useEffect(() => {
    if (!want) return;
    setWant(false);
    setTold((x) => ({ ...x, tried: true }));
    if (problems.length) toTop();
    else setReview(true);
  }, [want]);
  const save = () => {
    const from = document.activeElement as HTMLElement | null;
    from?.blur();
    // The sheet that opens gives the cursor back to where it finds it.
    from?.focus({ preventScroll: true });
    setWant(true);
  };

  /** Where to go once there is nothing left to save: first the page stops asking about it. */
  const [next, leave] = useState<string | null>(null);
  useUnsaved(dirty && !next);
  useEffect(() => {
    if (next) void go(next, { replace: true });
  }, [next]);

  const add = async (data: University, active: boolean) => {
    try {
      return (await api<{ id: number }>('POST', '/admin/universities', { data, active })).id;
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== 'slug_taken') throw e;
      // The very same: added a moment ago, only the answer did not arrive.
      const { universities } = await api<{ universities: UniLine[] }>('GET', '/admin/universities');
      const id = universities.find((x) => x.slug === data.slug)?.id;
      if (!id || !same(tidy((await api<UniFile>('GET', fileOf(id))).data), data)) throw e;
      await api('PUT', fileOf(id), { data, active });
      return id;
    }
  };
  /** The server does not take it: the form shows where. */
  const refuse = (list: string[], doc = mine) => {
    setRefused({ doc, list });
    setTold((x) => ({ ...x, tried: true }));
    toTop();
  };
  const store = (doc: University, base: University, active: boolean) =>
    act.run(async function again(): Promise<void> {
      const checked = (x: University) => tidy({ ...doc, ...(compared ? { checked_at: tashkentToday(), checked_by: 'staff' } : { checked_at: x.checked_at, checked_by: x.checked_by }) });
      try {
        if (!file) {
          const id = await add(checked(doc), active);
          refresh();
          // A student is waiting for it: the answer is the next step.
          const request = active ? Number(query.get('request')) : 0;
          toast(t(request ? 'made_answer' : 'made', { name: doc.name }));
          return leave(request ? `/staff/requests?answer=${request}&university=${id}` : `/staff/catalog/${id}`);
        }
        const path = fileOf(file.id);
        const now = await api<UniFile>('GET', path);
        const stands = tidy(now.data);
        const out = checked(stands);
        // The same already: saved a moment ago, only the answer did not arrive.
        if (!same(stands, out)) {
          if (say.changes(base, stands).length) {
            setReview(false);
            return setClash({ was: base, mine: doc, now });
          }
          await api('PUT', path, { data: out, was: now.updated_at });
        }
        setWas(out);
        setU(out);
        setTold(CALM);
        setReview(false);
        setClash(null);
        setCompared(false);
        put<UniFile>(path, { ...now, data: out, edited_by: me });
        refresh();
        toast(t('saved'));
      } catch (e) {
        // Somebody saved in this very moment: what they wrote is read first.
        if (e instanceof ApiError && e.code === 'changed') return again();
        if (!(e instanceof ApiError) || !['invalid_university', 'slug_taken'].includes(e.code)) throw e;
        setReview(false);
        setClash(null);
        if (e.code === 'invalid_university') return refuse(e.data.problems, doc);
        setTold((x) => ({ ...x, tried: true }));
        setTaken(doc.slug);
        lead('slug');
      }
    });
  const saveBoth = () => {
    const { doc, base } = rebase();
    if (!checkUniversity(doc).length) return void store(doc, base, true);
    // What each of them wrote was right, together it is not: the form shows where.
    setClash(null);
    setWant(true);
  };
  const undo = async () => {
    if (await confirm({ title: t('undo_ask'), text: t('undo_text'), yes: t('undo_yes'), no: t('keep'), danger: true })) fill(was);
  };

  return {
    draft, mine, was, rev, dirty, problems, tried: told.tried, part, top, show, lead, addProgram, save, undo, leave, refuse, busy: act.busy, error: act.error, compared, setCompared,
    review, closeReview: () => { act.clear(); setReview(false); }, store: (active: boolean) => void store(mine, was, active),
    clash, closeClash, saveBoth, /** Somebody has changed it while it is being edited here. */ news: changed && dirty && !act.busy ? file : null, openClash: () => setClash({ was, mine, now: file! }),
  };
}
