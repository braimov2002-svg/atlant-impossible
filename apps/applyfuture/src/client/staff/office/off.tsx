// Somebody leaves: their cases go to a colleague first, one after another, and only then the account is switched off.
import { useEffect, useRef, useState } from 'react';
import type { AppRow, StudentRow, TeamMember } from '../../../shared/types';
import { api, ApiError, qs } from '../../api';
import { useMe, useT } from '../../context';
import { invalidate, useAction } from '../../data';
import { team } from '../../i18n/office';
import { FormSheet } from '../../profile/sheet';
import { toast } from '../../ui/float';
import { Choice, ErrorLine, Meter, Skeleton } from '../../ui/kit';

interface Kept { apps: number[]; students: number[] }

/** The three parts of the queue that together are every open application. */
const OPEN = ['work', 'fix', 'university'];
/** The server has no list of what somebody keeps, so it is picked out of everybody's. */
async function keptBy(m: TeamMember): Promise<Kept> {
  const queue = m.applications ? await Promise.all(OPEN.map((filter) => api<{ applications: AppRow[] }>('GET', `/staff/queue${qs({ filter })}`))) : [];
  const page = (n: number) => api<{ students: StudentRow[]; total: number; page_size: number }>('GET', `/staff/students${qs({ page: n })}`);
  const first = await page(1);
  const rest = await Promise.all(Array.from({ length: Math.max(0, Math.ceil(first.total / first.page_size) - 1) }, (_, i) => page(i + 2)));
  return {
    apps: queue.flatMap((x) => x.applications).filter((a) => a.staff?.id === m.id).map((a) => a.id),
    students: [first, ...rest].flatMap((x) => x.students).filter((s) => s.manager?.id === m.id).map((s) => s.id),
  };
}

const QUEUE = '0';

export function OffSheet({ m, list, onClose }: { m: TeamMember; list: TeamMember[]; onClose: () => void }) {
  const t = useT(team);
  const me = useMe();
  const [kept, setKept] = useState<Kept>();
  const [to, setTo] = useState('');
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState(0);
  const look = useAction();
  const work = useAction();
  /** What is still to be handed over: after a stop it goes on from here. */
  const left = useRef<[path: string, body: object][]>(null);
  const { run } = look;
  useEffect(() => void run(async () => setKept(await keptBy(m))), [run, m]);

  const apps = m.applications && t('open_n', { n: m.applications });
  const students = kept?.students.length ? t('students_n', { n: kept.students.length }) : '';
  const has = !!(apps || students);
  const total = kept ? kept.apps.length + kept.students.length : 0;
  const send = () => {
    setTried(true);
    if (!kept || (has && !to)) return;
    void work.run(async () => {
      const id = Number(to);
      // Without somebody to carry on, the server itself gives everything back.
      left.current ??= id ? [...kept.students.map((s) => [`/staff/students/${s}`, { manager_id: id }] as [string, object]), ...kept.apps.map((a) => [`/applications/${a}/work`, { staff_id: id }] as [string, object])] : [];
      try {
        while (left.current.length) {
          try {
            await api('PATCH', ...left.current[0]);
          } catch (e) {
            // A colleague was quicker, or it is gone: nothing left to hand over there.
            if (!(e instanceof ApiError && (e.status === 409 || e.status === 404))) throw e;
          }
          left.current.shift();
          setDone(total - left.current.length);
        }
        await api('PATCH', `/admin/team/${m.id}`, { active: false });
      } finally {
        invalidate('/admin/team', '/staff', '/applications', '/messages');
      }
      toast(t('off_done', { name: m.name }));
      onClose();
    });
  };
  const heir = list.find((x) => String(x.id) === to);
  const beyond = kept ? m.applications - kept.apps.length : 0;
  const begun = done > 0 || work.busy;
  return (
    <FormSheet
      danger title={t('off_q', { name: m.name })} busy={work.busy} onClose={() => !work.busy && onClose()} onSend={send}
      yes={t(done && !work.busy ? 'off_again' : has && Number(to) ? 'off_yes_hand' : 'off_yes')}
    >
      <ul className="of-list">{([1, 2, 3] as const).map((n) => <li key={n}>{t(`off_${n}`)}</li>)}</ul>
      {!kept ? (
        look.error ? <ErrorLine error={look.error} /> : <div className="stack g12"><p className="muted">{t('off_look')}</p><Skeleton lines={2} /></div>
      ) : !has ? <p>{t('off_nothing')}</p> : begun ? null : (
        <div className="stack g12">
          <p><b>{t(apps && students ? 'off_both' : apps ? 'off_apps' : 'off_students', { apps, students })}</b></p>
          <Choice
            label={t('off_who')} value={to} onChange={setTo} error={tried && !to && t('off_who_none')}
            hint={to === QUEUE ? t('off_queue_text') : !heir ? undefined : heir.id === me.id ? t('off_mine_text') : !heir.seen_at ? t('off_new_text') : kept.apps.length ? t('off_to_text') : undefined}
            options={[...list.filter((x) => x.active && x.id !== m.id).map((x) => ({ value: String(x.id), label: x.id === me.id ? t('me') : x.name })), { value: QUEUE, label: t('off_queue') }]}
          />
          {beyond > 0 && Number(to) > 0 && <p className="muted">{t('off_more', { n: beyond })}</p>}
        </div>
      )}
      {begun && total > 0 && Number(to) > 0 && (
        <div className="stack g8" role="status">
          <p>{t(work.busy ? 'off_on' : 'off_stopped', { n: done, total })}</p>
          <Meter value={done} max={total} label={t('off_on', { n: done, total })} />
        </div>
      )}
      <ErrorLine error={work.error} />
    </FormSheet>
  );
}
