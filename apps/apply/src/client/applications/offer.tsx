// «Qabul qilindingiz!» – the one festive moment of the app, and the answer to the offer.
import { useEffect, useState } from 'react';
import { tashkentToday } from '../../shared/dates';
import { useFmt, useT } from '../context';
import { applications } from '../i18n/applications';
import { Btn } from '../ui/kit';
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
  const first = useFirstTime(a.id);
  const say = { uni: a.university.name, day: f.day(a.offer_until) };
  if (a.offer_until && a.offer_until < tashkentToday()) {
    return <Panel {...frame} title={t('offer_late_big')} text={t('offer_late', say)}><div className="ap-do"><Btn size="l" icon="chat-circle-text" onClick={frame.ask}>{t('ask')}</Btn></div></Panel>;
  }
  const words = (n: number) => Array.from({ length: n }, (_, i) => `${a.university.slug}${i || ''}`);
  return (
    <Panel
      {...frame} className={`ap-won ${first ? 'ap-first' : ''}`} title={t('offer_big')} text={t(a.offer_until ? 'offer_text' : 'offer_text_no_day', say)}
      cover={first && <div className="ap-band" aria-hidden="true">{words(24).map((w) => <Tile key={w} word={w} size={72} />)}</div>}
    >
      <TileRow words={words(14)} size={56} className="ap-tiles" />
      <div className="ap-do">
        <Btn size="l" onClick={() => frame.sure('accept')}>{t('accept')}</Btn>
        <Btn size="l" kind="line" onClick={() => frame.sure('decline')}>{t('decline')}</Btn>
      </div>
    </Panel>
  );
}
