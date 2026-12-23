// Everything that lies over the page: sheets, questions, short messages, menus.
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Lang } from '../../shared/names';
import { useT } from '../context';
import { translator } from '../i18n';
import { common } from '../i18n/common';
import { cover, useGuard } from '../router';
import { Btn, Icon, IconBtn, type Tone } from './kit';
import type { IconName } from './icons';

// --- sheet ---------------------------------------------------------------

/**
 * A panel over the page: rises from the bottom of a phone, stands in the middle of a
 * computer screen. Esc, «back» and a press beside it close it. With a keyboard at
 * hand the cursor goes to what is marked `data-first`; otherwise reading begins at the title.
 * `routed`: it was opened with an address of its own, so «back» closes it without our doing.
 */
export function Sheet({ title, onClose, children, foot, wide, tall, routed }: { title: ReactNode; onClose: () => void; children: ReactNode; foot?: ReactNode; wide?: boolean; tall?: boolean; routed?: boolean }) {
  const t = useT(common);
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => (routed ? undefined : cover(() => close.current())), [routed]);
  useEffect(() => {
    const d = ref.current!;
    const from = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    ((window.matchMedia('(pointer: fine)').matches && d.querySelector<HTMLElement>('[data-first]')) || d.querySelector<HTMLElement>('h2'))?.focus();
    // The page stands still until the last sheet has gone, whichever goes first.
    if (!state.sheets.length) document.body.style.overflow = 'hidden';
    set({ sheets: [...state.sheets, d] });
    return () => {
      set({ sheets: state.sheets.filter((x) => x !== d) });
      if (!state.sheets.length) document.body.style.overflow = '';
      if (d.open) d.close();
      // The dialog is already off the page: the browser itself no longer gives the focus back.
      from?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref} className={`sheet ${wide ? 'wide' : ''} ${tall ? 'tall' : ''}`} aria-labelledby={id}
      onCancel={(e) => {
        // A list of files that is left without a choice says «cancel» too.
        if (e.target !== ref.current) return;
        e.preventDefault();
        if (e.cancelable) return close.current();
        // Esc again and again: Chrome shuts the dialog without waiting for an answer. Open it anew, then ask.
        setTimeout(() => {
          if (ref.current && !ref.current.open) ref.current.showModal();
          close.current();
        });
      }}
      onPointerDown={(e) => {
        if (e.target !== ref.current) return;
        const r = ref.current.getBoundingClientRect();
        if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) close.current();
      }}
    >
      <div className="sheet-head"><h2 className="h2" id={id} tabIndex={-1} aria-live="polite">{title}</h2><IconBtn icon="x" label={t('close')} onClick={onClose} /></div>
      <div className="sheet-body">{children}</div>
      {foot && <div className="sheet-foot">{foot}</div>}
    </dialog>
  );
}

// --- questions and short messages ----------------------------------------

interface Ask { title: string; text?: string; yes: string; no?: string; danger?: boolean; answer: (yes: boolean) => void }
interface Told { id: number; text: string; tone: Tone; action?: { label: string; run: () => void } }
let state: { ask: Ask | null; told: Told[]; /** The open ones, the last on top. */ sheets: HTMLDialogElement[] } = { ask: null, told: [], sheets: [] };
const listeners = new Set<() => void>();
const set = (next: Partial<typeof state>) => {
  state = { ...state, ...next };
  listeners.forEach((fn) => fn());
};
let last = 0;

/** `if (await confirm({ title, yes })) …` */
export const confirm = (q: Omit<Ask, 'answer'>) =>
  new Promise<boolean>((resolve) => {
    state.ask?.answer(false);
    set({ ask: { ...q, answer: (yes) => { set({ ask: null }); resolve(yes); } } });
  });
/** Takes the question back: it has answered itself meanwhile. */
export const unask = () => state.ask?.answer(false);

/** A short message that leaves by itself, later where something can be pressed in it; said again, it stands there once. */
export function toast(text: string, o: { tone?: Tone; action?: Told['action'] } = {}) {
  const id = ++last;
  set({ told: [...state.told.filter((x) => x.text !== text).slice(-2), { id, text, tone: o.tone ?? 'ok', action: o.action }] });
  // Not from under the keyboard.
  const leave = () => (document.querySelector('.toasts :focus') ? void setTimeout(leave, 1000) : set({ told: state.told.filter((x) => x.id !== id) }));
  setTimeout(leave, o.action ? 8000 : 5000);
}

/** The last message that stood long enough to be read out. */
let heard = 0;
/** A screen reader says only what comes into a place that is there already: in a new one, what it has not said yet waits for a moment. */
function Toasts({ told }: { told: Told[] }) {
  const icon: Record<Tone, IconName> = { ok: 'check-circle/fill', plain: 'info/fill', off: 'info/fill', warn: 'warning/fill', bad: 'warning-circle/fill' };
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(setReady, 100, true);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (ready) heard = last;
  }, [ready, told]);
  return (
    <div className="toasts" aria-live="polite">
      {told.filter((x) => ready || x.id <= heard).map((x) => (
        <div key={x.id} className="toast">
          <Icon name={icon[x.tone]} />
          <span>{x.text}</span>
          {x.action && <button type="button" onClick={() => { x.action!.run(); set({ told: state.told.filter((y) => y.id !== x.id) }); }}>{x.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

/** Stands once at the top of the app and shows what confirm() and toast() ask for. */
export function Floats() {
  const t = useT(common);
  const { ask, told, sheets } = useSyncExternalStore((fn) => (listeners.add(fn), () => void listeners.delete(fn)), () => state);
  return (
    <>
      {ask && (
        <Sheet
          title={ask.title} onClose={() => ask.answer(false)}
          foot={<><Btn kind="line" onClick={() => ask.answer(false)}>{ask.no ?? t('cancel')}</Btn><Btn kind={ask.danger ? 'danger' : 'main'} onClick={() => ask.answer(true)}>{ask.yes}</Btn></>}
        >
          {ask.text && <p>{ask.text}</p>}
        </Sheet>
      )}
      {/* Outside an open sheet everything lies under its veil and is deaf: there the messages belong inside. */}
      {createPortal(<Toasts told={told} />, sheets.at(-1) ?? document.body)}
    </>
  );
}

/** The question before typed words are lost; answers whether they may go. */
export function mayLose() {
  const t = translator<typeof common>(document.documentElement.lang as Lang, common);
  return confirm({ title: t('unsaved'), text: t('unsaved_hint'), yes: t('leave'), no: t('stay'), danger: true });
}
/**
 * While `dirty`, asks before the page is left: once, however many parts of it are not saved.
 * What it gives back asks the same for a sheet that is about to close: `if (await free()) onClose()`.
 */
export function useUnsaved(dirty: boolean) {
  useGuard(dirty ? mayLose : null);
  return async () => !dirty || mayLose();
}

// --- menu ----------------------------------------------------------------

export interface MenuItem { label: string; icon?: IconName; run: () => void; bad?: boolean }
export function Menu({ label, icon = 'dots-three', items }: { label: string; icon?: IconName; items: (MenuItem | false | null | undefined)[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  /** The focus goes back to the menu's own button: a sheet opened from here gives it back there. */
  const shut = () => {
    setOpen(false);
    box.current?.querySelector('button')?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const buttons = () => [...box.current!.querySelectorAll<HTMLElement>('[role=menuitem]')];
    buttons()[0]?.focus();
    const away = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      const list = buttons();
      const at = list.indexOf(document.activeElement as HTMLElement);
      // Tab goes on from the button.
      if (e.key === 'Escape' || e.key === 'Tab') return shut();
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      list[(to + list.length) % list.length]?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <div className="menu" ref={box}>
      <IconBtn icon={icon} label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <div className="menu-list" role="menu" aria-label={label}>
          {items.map((x) => x && (
            <button key={x.label} type="button" role="menuitem" className={x.bad ? 'bad' : ''} onClick={() => { shut(); x.run(); }}>
              {x.icon && <Icon name={x.icon} size={20} />}{x.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
