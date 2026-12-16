import { can, Icon, PageHead, useApp } from '../ui';
import type { Key } from '../i18n';

/** Hisobotlar: one general place that leads to the object, subcontractor and contractor reports. */
export function ReportsHubPage() {
  const { t, user } = useApp();
  const rights = can(user);
  const objectOk = ['admin', 'warehouse', 'foreman', 'master', 'supply', 'pto'].includes(user.role) || (user.role === 'boss' && !!user.director);
  const links: [string, Key][] = [
    ...(objectOk ? ([['#/object-report', 'rep_menu_obj']] as [string, Key][]) : []),
    ...(rights.subcontractor ? ([['#/reports?section=subcontractor', 'rep_menu_sub']] as [string, Key][]) : []),
    ...(rights.contractor ? ([['#/reports?section=contractor', 'rep_menu_ctr']] as [string, Key][]) : []),
    ...(user.role === 'pto' ? ([['#/journal-reports', 'journal_reports']] as [string, Key][]) : []),
  ];
  return (
    <>
      <PageHead title={t('reports_hub')} />
      <div className="card flush list">
        {links.map(([href, key]) => (
          <a key={href} href={href} className="line" style={{ alignItems: 'center', justifyContent: 'flex-start' }}>
            <Icon name="list" /> <b>{t(key)}</b>
          </a>
        ))}
      </div>
    </>
  );
}
