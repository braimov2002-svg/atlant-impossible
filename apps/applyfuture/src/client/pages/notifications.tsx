import { useState } from 'react';
import { daysBetween, tashkentToday } from '../../shared/dates';
import { noticeText } from '../../shared/notify';
import type { Status } from '../../shared/status';
import type { Notice } from '../../shared/types';
import { api } from '../api';
import { useApp, useFmt, useMe, useT } from '../context';
import { put, useAction, useGet } from '../data';
import { settings } from '../i18n/settings';
import { Group } from '../profile/group';
import { Link } from '../router';
import type { IconName } from '../ui/icons';
import { Btn, Empty, ErrorLine, Icon, IconBtn, Page, Show } from '../ui/kit';
import '../css/profile.css';

interface Answer { notifications: Notice[]; unread: number }
/** As many as the server gives at once: a shorter answer is the last one. */
const PAGE = 50;

const ICONS: Record<Notice['kind'], IconName> = {
  status: 'paper-plane-tilt', note: 'note-pencil', doc_rejected: 'warning', doc_expiring: 'clock-countdown', deadline: 'clock-countdown', submit: 'clock-countdown', intake: 'calendar-blank',
  interview: 'video-camera', offer: 'clock-countdown', unanswered: 'clock-countdown', no_day: 'clock-countdown', letter: 'envelope-simple', message: 'chat-circle-text', request: 'buildings',
  closed: 'calendar-blank', gone: 'x-circle', waiting: 'clock-countdown', password_set: 'warning', new_paper: 'file-text', closing: 'clock-countdown', no_answer: 'clock-countdown', country_open: 'globe-simple', report: 'check-circle',
  new_application: 'tray', fixed: 'check-circle', student_step: 'paper-plane-tilt', new_letter: 'envelope-simple', new_request: 'buildings', overdue: 'warning', mail_refused: 'warning', new_report: 'flag',
};
const NEWS: Partial<Record<Status, IconName>> = { fix: 'warning', interview: 'video-camera', accepted: 'seal-check', enrolled: 'seal-check', rejected: 'x-circle', declined: 'x-circle', withdrawn: 'x-circle' };
const iconOf = (n: Notice) => (n.kind === 'status' || n.kind === 'student_step' ? NEWS[n.params.status!] : undefined) ?? ICONS[n.kind];

const dayOf = (n: Notice) => tashkentToday(new Date(`${n.created_at.replace(' ', 'T')}Z`));

export default function Notifications() {
  const me = useMe();
  const { lang } = useApp();
  const t = useT(settings);
  const f = useFmt();
  const q = useGet<Answer>('/notifications');
  /** Everything shown when older ones were asked for, and those. */
  const [more, setMore] = useState<{ list: Notice[]; end: boolean }>({ list: [], end: false });
  const all = useAction();
  const older = useAction();
  const student = me.role === 'student';

  /** At once on this page; the server is told beside it. */
  const read = (ids?: number[]) => {
    const seen = (n: Notice) => (n.read || (ids && !ids.includes(n.id)) ? n : { ...n, read: true });
    put<Answer>('/notifications', (a) => a && { notifications: a.notifications.map(seen), unread: ids ? Math.max(0, a.unread - ids.length) : 0 });
    setMore((m) => ({ ...m, list: m.list.map(seen) }));
    return api('POST', '/notifications/read', ids && { ids });
  };
  const readAll = () =>
    all.run(async () => {
      await read().catch((e: unknown) => {
        void q.reload();
        throw e;
      });
      // The number on the bell is asked for again whenever the page comes into sight.
      document.dispatchEvent(new Event('visibilitychange'));
    });

  return (
    <Page title={t('notifications')} back={student ? '/' : '/staff'} actions={<IconBtn icon="gear" label={t('where')} to="/settings" />}>
      <Show q={q} lines={8}>
        {({ notifications, unread }) => {
          const list = [...new Map([...more.list, ...notifications].map((n) => [n.id, n])).values()].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
          if (!list.length) return <Empty icon="bell" title={t('none')} action={<Btn kind="line" to="/settings">{t('where')}</Btn>}>{t(student ? 'none_student' : 'none_staff')}</Empty>;
          const days = [...new Set(list.map(dayOf))];
          const ago = (day: string) => daysBetween(day, tashkentToday());
          const next = () =>
            older.run(async () => {
              const { notifications: rest } = await api<Answer>('GET', `/notifications?before=${list.at(-1)!.id}`);
              setMore({ list: [...list, ...rest], end: rest.length < PAGE });
            });
          return (
            <>
              <div className="stack">
                <p className="answer">{unread ? t('unread', { n: unread }) : t('all_read')}</p>
                {unread > 0 && <p><Btn kind="soft" icon="checks" busy={all.busy} onClick={() => void readAll()}>{t('read_all')}</Btn></p>}
                <ErrorLine error={all.error} />
              </div>
              <div>
                {days.map((day) => (
                  <Group key={day} title={ago(day) < 1 ? t('today').replace(/^./, (c) => c.toUpperCase()) : ago(day) === 1 ? t('yesterday').replace(/^./, (c) => c.toUpperCase()) : f.day(day)}>
                    <ul className="rows">
                      {list.filter((n) => dayOf(n) === day).map((n) => {
                        const { title, body } = noticeText(n.kind, n.params, lang);
                        return (
                          <li key={n.id}>
                            <Link className={`row pf-note ${n.read ? '' : 'new'}`} to={n.link} onClick={() => void (n.read || read([n.id]).catch(() => {}))}>
                              <Icon name={iconOf(n)} size={24} />
                              <span className="row-main">
                                <span className="row-title">{!n.read && <span className="sr">{t('new')}: </span>}{title}</span>
                                {body && <span className="row-sub">{body}</span>}
                              </span>
                              <span className="pf-at">{f.moment(n.created_at).slice(-5)}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </Group>
                ))}
              </div>
              {!more.end && (more.list.length > 0 || notifications.length === PAGE) && <p><Btn kind="line" busy={older.busy} onClick={() => void next()}>{t('show_more')}</Btn></p>}
              <ErrorLine error={older.error} />
            </>
          );
        }}
      </Show>
    </Page>
  );
}
