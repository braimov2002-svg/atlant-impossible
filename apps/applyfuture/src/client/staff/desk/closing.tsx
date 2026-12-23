// The closing days ahead, as stops of a line: whose application has not gone out yet.
import { useState } from 'react';
import { daysBetween, tashkentToday } from '../../../shared/dates';
import type { Dashboard } from '../../../shared/types';
import { useFmt, useT } from '../../context';
import { desk } from '../../i18n/desk';
import { Link } from '../../router';
import { Btn, Section, StatusMark } from '../../ui/kit';

const FEW = 8;
export function Closing({ list }: { list: Dashboard['closing'] }) {
  const t = useT(desk);
  const f = useFmt();
  const [all, setAll] = useState(false);
  const today = tashkentToday();
  if (!list.length) return null;
  const days = new Map<string, typeof list>();
  for (const x of all ? list : list.slice(0, FEW)) days.set(x.close_on, [...(days.get(x.close_on) ?? []), x]);
  return (
    <Section title={t('closing')}>
      <ol className="route col dk-closing">
        {[...days].map(([day, some], n) => (
          <li key={day} className={daysBetween(today, day) <= 3 ? 'now bad' : n ? 'next' : 'now'}>
            <span className="st-dot" aria-hidden />
            <p><b>{f.day(day)}</b> <span className="muted">{f.until(day)}</span></p>
            {some.map((x) => (
              <Link key={x.id} to={`/staff/queue/${x.id}`}>
                <span><b>{x.student}</b><small>{x.university}</small></span>
                <span><StatusMark status={x.status} /><small>{t(x.ours ? 'tab_work' : 'tab_student')}</small></span>
              </Link>
            ))}
          </li>
        ))}
      </ol>
      {!all && list.length > FEW && <div className="dk-more"><Btn kind="quiet" size="s" onClick={() => setAll(true)}>{t('see_all', { n: list.length })}</Btn></div>}
    </Section>
  );
}
