import { Legal } from '../account/legal';
import { useApp, useT } from '../context';
import { account } from '../i18n/account';
import { legal } from '../i18n/legal';
import { Btn } from '../ui/kit';

const PARTS = ['who', 'what', 'why', 'sees', 'safe', 'keep', 'rights', 'minor', 'device'] as const;
const SHORT = { what: 'p_what_short', why: 'p_why_short', safe: 'p_safe_short', rights: 'p_rights_short', minor: 'p_minor_short' } as const;

export default function Privacy() {
  const { user, org } = useApp();
  const t = useT(legal);
  const a = useT(account);
  return (
    <Legal
      title={t('p_title')} answer={t('p_answer')}
      parts={PARTS.map((id) => ({
        id, title: t(`p_${id}`), text: t(`p_${id}_text`, { org: org.name }), short: id in SHORT ? t(SHORT[id as keyof typeof SHORT]) : undefined,
        after: id === 'rights' && user?.consent && <Btn kind="soft" to="/settings">{a('to_settings')}</Btn>,
      }))}
    />
  );
}
