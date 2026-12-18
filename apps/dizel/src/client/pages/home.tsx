import type { Key } from '../i18n';
import { Icon, PageHead, has, useApp } from '../ui';

/** The staff's first screen. Stock and approvals come with the next screens; for now, the way to each list. */
export function HomePage() {
  const { t, user } = useApp();
  const tiles: [string, string, Key, boolean][] = [
    ['/machines', 'truck', 'machines', has(user, 'machines')],
    ['/objects', 'building', 'objects', true],
    ['/products', 'box', 'products_short', true],
    ['/users', 'users', 'users', has(user, 'users')],
    ['/import', 'upload', 'import', has(user, 'import')],
    ['/settings', 'gear', 'settings', true],
  ];
  return (
    <>
      <div className="hero">
        <div>
          <p className="hero-kicker">{t('company')}</p>
          <h1>{t('app_short')}</h1>
          <p>{user.name} · {t(`role_${user.role}` as Key)}</p>
        </div>
      </div>
      <PageHead title={t('home')} />
      <div className="grid">
        {tiles.filter((x) => x[3]).map(([path, icon, label]) => (
          <a key={path} className="card tile link-tile" href={`#${path}`}>
            <Icon name={icon} size={26} />
            <b>{t(label)}</b>
          </a>
        ))}
      </div>
    </>
  );
}
