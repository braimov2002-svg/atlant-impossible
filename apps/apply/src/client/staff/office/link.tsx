// The link that lets a colleague in. The server keeps only its print, so it is shown once.
import { useState } from 'react';
import { useT } from '../../context';
import { team } from '../../i18n/office';
import { confirm, Sheet } from '../../ui/float';
import { Btn, CopyBtn, Input } from '../../ui/kit';
import { Steps } from '../../ui/line';

export interface Fresh {
  name: string;
  email: string;
  link: string;
  /** How long it works. */
  days: 1 | 7;
  /** Has never been in the app: the terms come before the work. */
  first: boolean;
}

export function LinkSheet({ name, email, link, days, first, onClose }: Fresh & { onClose: () => void }) {
  const t = useT(team);
  const [given, setGiven] = useState(false);
  // A phone sends it straight to where the two of them talk anyway.
  const phone = 'share' in navigator && window.matchMedia('(pointer: coarse)').matches;
  const share = () => void navigator.share({ text: t('link_text'), url: link }).then(() => setGiven(true), () => {});
  const close = async () => {
    if (given || (await confirm({ title: t('link_lose'), text: t('link_lose_text'), yes: t('link_leave'), no: t('link_back') }))) onClose();
  };
  const sees = [
    { title: t('link_step_1'), text: t('link_step_1_text') },
    ...(first ? [{ title: t('link_step_2') }] : []),
    { title: t('link_step_3'), text: t('link_step_3_text', { email }) },
  ];
  return (
    <Sheet title={t('link_ready')} onClose={() => void close()} foot={<Btn kind="line" onClick={() => void close()}>{t('done')}</Btn>}>
      <div className="stack g20">
        <p>{t(days === 7 ? 'link_new' : 'link_again', { name })}</p>
        <div className="stack g12">
          <Input readOnly label={t('link_of', { name })} value={link} onChange={() => {}} onFocus={(e) => e.currentTarget.select()} onCopy={() => setGiven(true)} />
          <div className="cluster">
            {phone && <Btn size="s" icon="share-network" onClick={share}>{t('link_share')}</Btn>}
            <span onClick={() => setGiven(true)}><CopyBtn kind={phone ? 'line' : 'main'} text={link}>{t('link_copy')}</CopyBtn></span>
          </div>
        </div>
        <p>{t(days === 7 ? 'link_7' : 'link_24')}</p>
        <div className="stack g12">
          <h3 className="h3">{t('link_sees')}</h3>
          <Steps label={t('link_sees')} steps={sees.map((x, i) => ({ ...x, state: i ? 'next' : 'now' }))} />
        </div>
        <p className="muted">{t('link_once')}</p>
      </div>
    </Sheet>
  );
}
