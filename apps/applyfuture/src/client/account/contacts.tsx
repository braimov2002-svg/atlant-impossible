import { useApp, useFmt, useT } from '../context';
import { account } from '../i18n/account';
import type { IconName } from '../ui/icons';
import { Icon, Rows } from '../ui/kit';

/** The ways to reach our staff, as far as the agency has filled them in. */
export function Contacts() {
  const { org } = useApp();
  const t = useT(account);
  const f = useFmt();
  const ways: [IconName, string, string, string][] = [];
  if (org.phone) ways.push(['phone', `tel:${org.phone.replace(/[^\d+]/g, '')}`, f.phone(org.phone), t('call')]);
  if (org.telegram) ways.push(['telegram-logo', `https://t.me/${org.telegram}`, `@${org.telegram}`, t('telegram')]);
  if (org.email) ways.push(['envelope-simple', `mailto:${org.email}`, org.email, t('letter')]);
  if (!ways.length) return null;
  return (
    <div className="ac-ways">
      <Rows>
        {ways.map(([icon, href, title, sub]) => (
          <li key={href}>
            <a className="row" href={href} {...(icon === 'telegram-logo' ? { target: '_blank', rel: 'noreferrer' } : {})}>
              <Icon name={icon} size={26} /><span className="row-main"><span className="row-title">{title}</span><span className="row-sub">{sub}</span></span>
            </a>
          </li>
        ))}
      </Rows>
      {org.hours && <p className="small muted">{f.hours(org.hours)}</p>}
    </div>
  );
}
