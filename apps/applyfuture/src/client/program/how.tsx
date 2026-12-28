// How the application gets there, and who does what. An institution that is no partner takes it at its own
// door: there the student submits it themselves, and we never go into anybody's account.
import { applicationFee, type Program, type University } from '../../shared/catalog';
import { useT } from '../context';
import { program as words } from '../i18n/program';
import { useSay } from '../say';
import type { IconName } from '../ui/icons';
import { Btn, Facts, Icon } from '../ui/kit';
import { Out } from './facts';
import { Part } from './part';

export function How({ u, p }: { u: University; p: Program }) {
  const t = useT(words);
  const say = useSay();
  const official = say.told(p.checked, u.sources).href ?? u.sources.find((s) => s.kind === 'official')?.url ?? u.website;
  const fee = applicationFee(p);
  const partner = u.submit !== 'portal';
  const open = <span className="pg-open">{t('undetermined')}</span>;
  return (
    <Part id="how" title={t('how')} brief={t(`b_${u.submit}`)}>
      <div className="stack g20">
        <div className="stack g8">
          <h3 className="h3">{t(`s_${u.submit}`)}</h3>
          <p className="prose">{t(`s_${u.submit}_text`)}</p>
        </div>
        {!partner && (
          <div className="pg-shared">
            <Side title={t('you_do')} does={[
              ['paper-plane-tilt', t(p.method === 'portal' || p.method === 'national' ? `you_send_${p.method}` : 'you_send')],
              // Free of charge is worth saying; that nobody knows it, not here.
              ...(fee?.amount === 0 ? [] : [['coins', t('you_pay')] as [IconName, string]]),
              ['check-circle', t('you_tell')],
            ]} />
            <Side title={t('we_do')} does={[['clipboard-text', t('we_check')], ['package', t('we_pack')], ['clock-countdown', t('we_watch')]]} />
          </div>
        )}
        <Facts items={[
          [t('f_submit'), t(!partner && p.method !== 'portal' && p.method !== 'national' ? 't_outside' : `t_${u.submit}`)],
          [t('f_method'), !partner && (p.method ? t(`m_${p.method}`) : open)],
          // One that is only possible stands among the requirements already, with what the page says of it.
          [t('f_interview'), !p.needs.some((n) => n.kind === 'interview' && n.soft && n.value) && (p.interview ? t(`i_${p.interview}`) : open)],
          // A partner's own door is open too. It is told, but no button leads past the one here.
          [t('f_alone'), partner && !!p.method && <span className="pg-value">{t(`m_${p.method}`)}{p.apply_url && <Out href={p.apply_url}>{t('open_apply')}</Out>}</span>],
        ]} />
        <div className="cluster">
          {!partner && p.apply_url && <Btn kind="soft" size="s" href={p.apply_url}>{t('open_apply')}</Btn>}
          <Btn kind="line" size="s" href={official}>{t('open_official')}</Btn>
        </div>
      </div>
    </Part>
  );
}
const Side = ({ title, does }: { title: string; does: [IconName, string][] }) => (
  <div>
    <p className="h3">{title}</p>
    <ul>{does.map(([icon, text]) => <li key={icon}><Icon name={icon} size={20} /><span>{text}</span></li>)}</ul>
  </div>
);
