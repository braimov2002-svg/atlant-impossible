// A line of the log in words, and where it leads.
import type { ReactNode } from 'react';
import { DOC_TYPES, type DocType } from '../../../shared/names';
import type { Status } from '../../../shared/status';
import type { LogRow } from '../../../shared/types';
import { useFmt, useT } from '../../context';
import { sections } from '../../i18n/fields';
import { deeds } from '../../i18n/people';
import { Link } from '../../router';
import { sectionOf } from '../../sections';
import { dayOf } from './when';

/** `n` equal ones on one day, the first of them at `from`. */
export interface Deed extends LogRow { n: number; from: string; /** The student was erased later, and what was done went with them. */ gone: boolean }

const ABOUT_STUDENT = ['file', 'doc_add', 'doc_delete', 'profile', 'portal_password', 'review', 'status', 'take'];
/** Newest first, by day; whoever opened the same page ten times takes one line. */
export function byDay(rows: LogRow[]) {
  const days = new Map<string, Deed[]>();
  for (const r of rows) {
    const day = dayOf(r.at);
    const list = days.get(day) ?? [];
    days.set(day, list);
    const gone = !r.student && ABOUT_STUDENT.includes(r.action);
    const same = list.find((x) => x.by === r.by && (gone ? x.gone : !x.gone && x.action === r.action && x.ref === r.ref && x.student?.id === r.student?.id));
    if (same) Object.assign(same, { n: same.n + 1, from: r.at });
    else list.push({ ...r, n: 1, from: r.at, gone });
  }
  return [...days];
}

const SETTINGS = { org: 'set_org', rules: 'set_rules', rates: 'set_rates', rates_on: 'set_rates', rates_auto: 'set_rates_auto', mail: 'set_mail', google: 'set_google' } as const;
export function useDeed() {
  const t = useT(deeds);
  const part = useT(sections);
  const f = useFmt();
  const role = (x: string) => t(x === 'admin' ? 'role_admin' : 'role_staff').toLowerCase();
  const app = (id: string, text: string) => <Link className="link" to={`/staff/queue/${id}`}>{text}</Link>;
  const list = (x: string[]) => [...new Set(x)].join(', ');
  return ({ action, ref, gone, by }: Deed): { text: ReactNode; note?: string } => {
    if (gone) return { text: t('gone') };
    switch (action) {
      case 'file': case 'doc_add': case 'doc_delete': case 'review': {
        const [type, verdict] = ref in DOC_TYPES ? [ref] : (/^(\w+): (verified|rejected)$/.exec(ref)?.slice(1) ?? []);
        return { text: t(action, { what: type ? f.doc(type as DocType) : ref }), note: verdict && t(verdict as 'verified') };
      }
      case 'profile':
        return { text: ref ? t('profile_edit', { what: list(ref.split(',').map((x) => part(sectionOf(x)))) }) : t('profile') };
      case 'portal_password':
        return { text: app(ref, t('portal')) };
      case 'status': {
        const [, id, from, to] = /^(\d+): (\w+) > (\w+)$/.exec(ref) ?? [];
        return { text: <>{t('status')} {app(id, f.status(to as Status))}</>, note: t('was', { from: f.status(from as Status) }) };
      }
      case 'take':
        return /^\d+$/.test(ref) ? { text: app(ref, t('take_app')) } : { text: !ref ? t('take_none') : ref === by ? t('take_self') : t('take', { name: ref }) };
      case 'reset_link':
        return { text: ref ? t('key_of', { name: ref }) : t('key') };
      case 'role': {
        // «Ali Valiyev: staff», «Ali Valiyev: staff > admin, off, name > Ali Vali»
        const [, name = '', what = ''] = /^(.*?): (.*)$/.exec(ref) ?? [];
        return {
          text: what.split(/, (?=on|off|name)/).map((x) => {
            const [from, to] = x.split(' > ');
            if (x === 'on' || x === 'off') return t(`role_${x}`, { name });
            if (!to) return t('role_new', { name, role: role(from) });
            return from === 'name' ? t('role_name', { name, to }) : t('role_to', { name, role: role(to) });
          }).join('. '),
        };
      }
      case 'settings':
        return { text: t('settings', { what: list(ref.split(',').map((x) => t(SETTINGS[x as keyof typeof SETTINGS]))) }) };
      case 'catalog': {
        const [what, how] = ref.split(': ');
        if (what === 'import') return { text: t('cat_import', { n: how }) };
        return { text: t(`cat_${how as 'added'}`, { what }) };
      }
      default:
        return { text: t(action) };
    }
  };
}
