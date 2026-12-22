import { Legal } from '../account/legal';
import { useApp, useT } from '../context';
import { legal } from '../i18n/legal';

const PARTS = ['who', 'do', 'no', 'you', 'days', 'money', 'account', 'fault', 'dispute'] as const;
const SHORT = { do: 't_do_short', no: 't_no_short', you: 't_you_short', days: 't_days_short', money: 't_money_short' } as const;

export default function Terms() {
  const { org } = useApp();
  const t = useT(legal);
  return (
    <Legal
      title={t('t_title')} answer={t('t_answer')}
      parts={PARTS.map((id) => ({ id, title: t(`t_${id}`), text: t(`t_${id}_text`, { org: org.name }), short: id in SHORT ? t(SHORT[id as keyof typeof SHORT]) : undefined }))}
    />
  );
}
