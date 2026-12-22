import type { Connections } from '../../../shared/types';
import { useT } from '../../context';
import { links } from '../../i18n/office';
import { Fold, Input } from '../../ui/kit';
import { How, Out, Said, State, Step, Value } from './how';
import { Drop, useKeys } from './keys';

export function Google({ c }: { c: Connections['google'] }) {
  const t = useT(links);
  return c.on ? (
    <>
      <State tone="ok" word={t('on')}>{t('google_on')}</State>
      <Fold key="change" title={t('change')}><div className="stack of-start"><Said say={t('google_all')} /><Drop what="google" own={c.own} /></div></Fold>
    </>
  ) : (
    <>
      <State tone="off" word={t('off')}>{t('google_off')}</State>
      <Fold key="how" title={t('how')}><Connect callback={c.callback} /></Fold>
    </>
  );
}

function Connect({ callback }: { callback: string }) {
  const t = useT(links);
  const { form, input, button } = useKeys('google', {
    id: (v) => !/^[\w-]+\.apps\.googleusercontent\.com$/.test(v) && 'invalid:google_id',
    secret: (v) => !v && 'required:google_secret',
  });
  return (
    <form {...form}>
      <How>
        <Step say={t('go_1')}><Out to="https://console.cloud.google.com">{t('open_site', { site: 'Google Cloud' })}</Out></Step>
        <Step say={t('go_2')}><Value text={callback} /></Step>
        <Step say={t('go_3')}>
          <Input label="Client ID" {...input('id')} />
          <Input label="Client secret" {...input('secret')} />
        </Step>
        <Step say={t('go_4')} />
        <Step say={t('go_5')}>{button}</Step>
      </How>
    </form>
  );
}
