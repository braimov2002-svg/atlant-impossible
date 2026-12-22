// What waits at the data desk, on the first page of our day: students only see what one of us has confirmed.
import type { Dashboard } from '../../../shared/types';
import { useT } from '../../context';
import { desk } from '../../i18n/desk';
import type { IconName } from '../../ui/icons';
import { Icon, Row, Rows, Section } from '../../ui/kit';

const LINES: [key: keyof Dashboard['data'], icon: IconName, to: string][] = [
  ['reports', 'flag', '/staff/data/reports'],
  ['old', 'clock-countdown', '/staff/data/queue?kind=old'],
  ['drafts', 'list-magnifying-glass', '/staff/data/queue'],
];

export function DataPart({ data }: { data: Dashboard['data'] }) {
  const t = useT(desk);
  const lines = LINES.filter(([key]) => data[key] > 0);
  if (!lines.length) return null;
  return (
    <Section title={t('data')}>
      <Rows>{lines.map(([key, icon, to]) => <Row key={key} to={to} lead={<Icon name={icon} size={24} />} title={t(`data_${key}`, { n: data[key] })} />)}</Rows>
    </Section>
  );
}
