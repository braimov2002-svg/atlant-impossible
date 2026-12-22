// «Qabul qilindingiz!» – the one festive moment of the app, and the answer to the offer.
import { useEffect, useState } from 'react';
import { tashkentToday } from '../../shared/dates';
import { api } from '../api';
import { useFmt, useT } from '../context';
import { useAction } from '../data';
import { applications } from '../i18n/applications';
import { confirm } from '../ui/float';
import { Btn, ErrorLine } from '../ui/kit';
import { Tile, TileRow } from '../ui/tile';
import { Panel, type Frame } from './panel';

/** The tiles run over the panel when the news is seen for the first time on this device; after that they stay a border. */
function useFirstTime(id: number) {
  const key = `apply:won:${id}`;
  const [first] = useState(() => {
    try {
      return !localStorage.getItem(key);
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, '1');
    } catch {
      // Without storage there is only the border.
    }
  }, [key]);
  return first;
}

export function Offer(frame: Frame) {
  const { a } = frame;
  const t = useT(applications);
  const f = useFmt();
  const { busy, error, run } = useAction();
  const first = useFirstTime(a.id);
  const uni = a.university.name;
  const day = f.day(a.offer_until);
  const late = !!a.offer_until && a.offer_until < tashkentToday();
  const answer = async (accept: boolean) => {
    const sure = accept
      ? await confirm({ title: t('accept_q'), text: t('accept_text', { uni, program: f.text(a.program.name), term: f.term(a.term) }), yes: t('accept_yes'), no: t('not_yet') })
      : await confirm({ title: t('decline_q'), text: t('decline_text', { uni }), yes: t('decline_yes'), no: t('not_yet'), danger: true });
    if (!sure) return;
    await run(async () => {
      await api('POST', `/applications/${a.id}/offer`, { accept });
      await frame.moved();
    });
  };
  const words = (n: number) => Array.from({ length: n }, (_, i) => `${a.university.slug}${i || ''}`);
  return (
    <Panel
      {...frame} className={`ap-won ${first ? 'ap-first' : ''}`} title={t('offer_big')} text={t(late ? 'offer_late' : a.offer_until ? 'offer_text' : 'offer_text_no_day', { uni, day })}
      cover={first && <div className="ap-band" aria-hidden="true">{words(24).map((w) => <Tile key={w} word={w} size={72} />)}</div>}
    >
      <TileRow words={words(14)} size={56} className="ap-tiles" />
      <div className="ap-do">
        {late ? <Btn size="l" icon="chat-circle-text" onClick={frame.ask}>{t('ask')}</Btn> : (
          <>
            <Btn size="l" busy={busy} onClick={() => void answer(true)}>{t('accept')}</Btn>
            <Btn size="l" kind="line" disabled={busy} onClick={() => void answer(false)}>{t('decline')}</Btn>
          </>
        )}
      </div>
      <ErrorLine error={error} />
    </Panel>
  );
}
