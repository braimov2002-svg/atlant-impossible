// What waits at the data desk, on the first page of our day: students only see what one of us has confirmed.
import type { Dashboard } from '../../../shared/types';
import { useT } from '../../context';
import { desk } from '../../i18n/desk';
import type { IconName } from '../../ui/icons';
import { Icon, Row, Rows, Section } from '../../ui/kit';

type Line = [key: keyof Dashboard['data'] | 'ready', icon: IconName, to: string, n: number];
const LINES: [key: keyof Dashboard['data'], icon: IconName, to: string][] = [
  ['reports', 'flag', '/staff/data/reports'],
  ['old', 'clock-countdown', '/staff/data/queue?kind=old'],
  ['drafts', 'list-magnifying-glass', '/staff/data/queue'],
];

export function DataPart({ d: { data, ready } }: { d: Dashboard }) {
  const t = useT(desk);
  const lines: Line[] = [
    ...(ready ? [['ready', 'seal-check', `/staff/data/${ready.country}?show=ready`, ready.n] satisfies Line] : []),
    ...LINES.map(([key, icon, to]): Line => [key, icon, to, data[key]]).filter(([, , , n]) => n > 0),
  ];
  if (!lines.length) return null;
  return (
    <Section title={t('data')}>
      <Rows>{lines.map(([key, icon, to, n]) => <Row key={key} to={to} lead={<Icon name={icon} size={24} />} title={t(`data_${key}`, { n })} />)}</Rows>
    </Section>
  );
}
