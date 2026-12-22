// Everything that lies over the page: sheets, questions, short messages, menus.
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useT } from '../context';
import { common } from '../i18n/common';
import { useGuard } from '../router';
import { Btn, Icon, IconBtn, type Tone } from './kit';
import type { IconName } from './icons';

// --- sheet ---------------------------------------------------------------

/**
 * A panel over the page: rises from the bottom of a phone, stands in the middle of a
 * computer screen. Esc, «back» on Android and a press beside it close it.
 */
export function Sheet({ title, onClose, children, foot, wide, tall }: { title: ReactNode; onClose: () => void; children: ReactNode; foot?: ReactNode; wide?: boolean; tall?: boolean }) {
  const t = useT(common);
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const d = ref.current!;
    const from = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      if (d.open) d.close();
      // The dialog is already off the page: the browser itself no longer gives the focus back.
      from?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref} className={`sheet ${wide ? 'wide' : ''} ${tall ? 'tall' : ''}`} aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); close.current(); }}
      onPointerDown={(e) => {
        if (e.target !== ref.current) return;
        const r = ref.current.getBoundingClientRect();
        if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) close.current();
      }}
    >
      <div className="sheet-head"><h2 className="h2" id={id}>{title}</h2><IconBtn icon="x" label={t('close')} onClick={onClose} /></div>
      <div className="sheet-body">{children}</div>
      {foot && <div className="sheet-foot">{foot}</div>}
    </dialog>
  );
}

// --- questions and short messages ----------------------------------------

interface Ask { title: string; text?: string; yes: string; no?: string; danger?: boolean; answer: (yes: boolean) => void }
interface Told { id: number; text: string; tone: Tone; action?: { label: string; run: () => void } }
let state: { ask: Ask | null; told: Told[] } = { ask: null, told: [] };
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

/** A short message that leaves by itself. */
export function toast(text: string, o: { tone?: Tone; action?: Told['action'] } = {}) {
  const id = ++last;
  set({ told: [...state.told.slice(-2), { id, text, tone: o.tone ?? 'ok', action: o.action }] });
  setTimeout(() => set({ told: state.told.filter((x) => x.id !== id) }), o.action ? 8000 : 3500);
}

/** Stands once at the top of the app and shows what confirm() and toast() ask for. */
export function Floats() {
  const t = useT(common);
  const { ask, told } = useSyncExternalStore((fn) => (listeners.add(fn), () => void listeners.delete(fn)), () => state);
  const icon: Record<Tone, IconName> = { ok: 'check-circle/fill', plain: 'info/fill', off: 'info/fill', warn: 'warning/fill', bad: 'warning-circle/fill' };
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
      <div className="toasts" aria-live="polite">
        {told.map((x) => (
          <div key={x.id} className="toast">
            <Icon name={icon[x.tone]} />
            <span>{x.text}</span>
            {x.action && <button type="button" onClick={() => { x.action!.run(); set({ told: state.told.filter((y) => y.id !== x.id) }); }}>{x.action.label}</button>}
          </div>
        ))}
      </div>
    </>
  );
}

/** While `dirty`, asks before the page is left. */
export function useUnsaved(dirty: boolean) {
  const t = useT(common);
  const ask = useCallback(() => confirm({ title: t('unsaved'), text: t('unsaved_hint'), yes: t('leave'), no: t('stay'), danger: true }), [t]);
  useGuard(dirty ? ask : null);
}

// --- menu ----------------------------------------------------------------

export interface MenuItem { label: string; icon?: IconName; run: () => void; bad?: boolean }
export function Menu({ label, icon = 'dots-three', items }: { label: string; icon?: IconName; items: (MenuItem | false | null | undefined)[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const buttons = () => [...box.current!.querySelectorAll<HTMLElement>('[role=menuitem]')];
    buttons()[0]?.focus();
    const away = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => {
      const list = buttons();
      const at = list.indexOf(document.activeElement as HTMLElement);
      if (e.key === 'Escape') {
        setOpen(false);
        box.current?.querySelector('button')?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        list[(at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
      }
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
      <IconBtn icon={icon} label={label} aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <div className="menu-list" role="menu">
          {items.map((x) => x && (
            <button key={x.label} type="button" role="menuitem" className={x.bad ? 'bad' : ''} onClick={() => { setOpen(false); x.run(); }}>
              {x.icon && <Icon name={x.icon} size={20} />}{x.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
