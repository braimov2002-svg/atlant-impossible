// Settings of the office: how students reach us, the numbers the app reckons with, and what it is connected to.
import type { Settings } from '../../shared/types';
import { useT } from '../context';
import { useGet } from '../data';
import { links, office } from '../i18n/office';
import { go, useRoute } from '../router';
import { Banner, Btn, Page, Show, Tabs } from '../ui/kit';
import { ContactsPart, SETTINGS } from './office/contacts';
import { LinksPart } from './office/links';
import { RatesPart } from './office/rates';
import { RulesPart } from './office/rules';
import { useTroubles } from './office/troubles';
import '../css/account.css';
import '../css/profile.css';
import '../css/office.css';

const PARTS = ['contacts', 'rules', 'rates', 'links'] as const;
type Part = (typeof PARTS)[number];

export default function Office() {
  const t = useT(office);
  const say = useT(links);
  const { query } = useRoute();
  const part = PARTS.find((p) => p === query.get('part')) ?? 'contacts';
  // Like leaving a page: what is not saved is asked about first.
  const open = (p: Part) => void go(p === 'contacts' ? '/staff/office' : `/staff/office?part=${p}`, { replace: true });
  const q = useGet<Settings>(SETTINGS);
  const n = useTroubles()?.length ?? 0;
  return (
    <Page title={t('title')}>
      <Tabs label={t('parts')} value={part} onChange={open} tabs={PARTS.map((key) => ({ key, label: t(key), count: key === 'links' && n ? n : undefined }))} />
      {n > 0 && part !== 'links' && <Banner tone="warn" title={say('fix', { n })} action={<Btn kind="line" size="s" onClick={() => open('links')}>{t('see')}</Btn>} />}
      {part === 'links' ? <LinksPart /> : (
        <Show q={q} lines={8}>{(s) => (part === 'contacts' ? <ContactsPart kept={s.org} /> : part === 'rules' ? <RulesPart kept={s.rules} /> : <RatesPart kept={s} />)}</Show>
      )}
    </Page>
  );
}
