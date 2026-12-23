// The photographed pages of one paper before they become a PDF: look closely, turn, put in order.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useT } from '../context';
import { dict } from '../i18n';
import { draw, openPicture } from '../scan';
import { Banner, Icon } from '../ui/kit';
import { Zoom } from '../ui/viewer';

const texts = dict({
  pages: ['Sahifalar', 'Страницы', 'Pages'],
  page_n: ['{n}-sahifa', 'Страница {n}', 'Page {n}'],
  page_of: ['{n}-sahifa, jami {all} ta', 'Страница {n} из {all}', 'Page {n} of {all}'],
  page_small: ['{n}-sahifa, rasm kichik', 'Страница {n}, фото маленькое', 'Page {n}, the picture is small'],
  small: ["Bu rasm kichik, yozuvni o'qib bo'lmasligi mumkin. Yaxshisi, yaqinroqdan qayta suratga oling.", 'Это фото маленькое, текст может не читаться. Лучше переснимите поближе.', 'This picture is small, so the text may be hard to read. It is better to take it again, closer up.'],
  turn: ['Burish', 'Повернуть', 'Turn'],
  earlier: ['Oldinroq', 'Раньше', 'Earlier'],
  later: ['Keyinroq', 'Позже', 'Later'],
  drop: ["O'chirish", 'Убрать', 'Remove'],
});

export interface PageShot {
  id: number;
  blob: Blob;
  width: number;
  height: number;
  /** A small picture of it, as an address. */
  thumb: string;
  /** Quarter turns to the right. */
  turns: number;
  /** Its letters will be hard to read. */
  small: boolean;
}

/** `children`: ways to add another page. */
export function Pages({ pages, onChange, off, children }: { pages: PageShot[]; onChange: (pages: PageShot[]) => void; off?: boolean; children?: ReactNode }) {
  const t = useT(texts);
  const [at, setAt] = useState(0);
  const count = useRef(0);
  // A page just added is the one to look at.
  useEffect(() => {
    if (pages.length > count.current) setAt(pages.at(-1)!.id);
    count.current = pages.length;
  }, [pages]);
  const i = Math.max(0, pages.findIndex((p) => p.id === at));
  const page = pages[i];
  const many = pages.length > 1;
  const strip = useRef<HTMLOListElement>(null);
  // It may stand far to the side.
  useEffect(() => {
    const now = strip.current?.querySelector<HTMLElement>('[aria-current]');
    if (now) strip.current!.scrollLeft = now.offsetLeft - (strip.current!.clientWidth - now.clientWidth) / 2;
  }, [i, pages.length]);
  const move = (by: number) => {
    const list = pages.filter((p) => p !== page);
    list.splice(i + by, 0, page);
    onChange(list);
  };
  const remove = () => {
    if (many) setAt((pages[i + 1] ?? pages[i - 1]).id);
    onChange(pages.filter((p) => p !== page));
  };
  return (
    <div className="stack g12">
      <p className="sr" role="status">{many && t('page_of', { n: i + 1, all: pages.length })}</p>
      <Zoom key={page.id} name={t('page_n', { n: i + 1 })}><Look shot={page} /></Zoom>
      {many && (
        <ol ref={strip} className="pa-strip" aria-label={t('pages')}>
          {pages.map((p, n) => (
            <li key={p.id}>
              <button type="button" aria-label={t(p.small ? 'page_small' : 'page_n', { n: n + 1 })} aria-current={n === i || undefined} onClick={() => setAt(p.id)}>
                <img src={p.thumb} alt="" style={{ rotate: `${p.turns * 90}deg` }} /><b>{n + 1}</b>{p.small && <Icon name="warning/fill" size={20} />}
              </button>
            </li>
          ))}
        </ol>
      )}
      <div className="pa-tools">
        <button type="button" disabled={off} onClick={() => onChange(pages.map((p) => (p === page ? { ...p, turns: (p.turns + 1) % 4 } : p)))}><Icon name="arrow-clockwise" />{t('turn')}</button>
        {many && <button type="button" disabled={off} aria-disabled={i === 0} onClick={() => i > 0 && move(-1)}><Icon name="arrow-left" />{t('earlier')}</button>}
        {many && <button type="button" disabled={off} aria-disabled={i === pages.length - 1} onClick={() => i < pages.length - 1 && move(1)}><Icon name="arrow-right" />{t('later')}</button>}
        <button type="button" disabled={off} onClick={remove}><Icon name="trash" />{t('drop')}</button>
      </div>
      {page.small && <Banner tone="warn">{t('small')}</Banner>}
      {children}
    </div>
  );
}

function Look({ shot }: { shot: PageShot }) {
  const box = useRef<HTMLCanvasElement>(null);
  // Takes its room before it is drawn, so that nothing below it jumps.
  const [room] = useState(shot.turns % 2 ? { width: shot.height, height: shot.width } : { width: shot.width, height: shot.height });
  useEffect(() => {
    let live = true;
    void openPicture(shot.blob).then((img) => {
      const c = box.current;
      if (live && c) {
        const big = draw(img, shot.turns);
        Object.assign(c, { width: big.width, height: big.height });
        c.getContext('2d')!.drawImage(big, 0, 0);
      }
      img.close();
    });
    return () => void (live = false);
  }, [shot]);
  return <canvas className="pa-look" ref={box} {...room} />;
}
