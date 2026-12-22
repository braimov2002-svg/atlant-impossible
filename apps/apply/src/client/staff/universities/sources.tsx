// The pages the numbers were taken from.
import type { Source } from '../../../shared/catalog';
import { useT } from '../../context';
import { places } from '../../i18n/places';
import { unis } from '../../i18n/universities';
import { Btn, Tag } from '../../ui/kit';
import { useDraft } from './draft';
import { At, Item, Line, One } from './fields';

const isLink = (s: string) => /^https?:\/\/\S+\.\S+$/.test(s.trim());
/** 'https://www.wsu.ac.kr/english/…' → 'wsu.ac.kr' */
export const siteOf = (url: string) => /^https?:\/\/(?:www\.)?([^/?#]+)/.exec(url)?.[1] ?? url;

export function Sources() {
  const t = useT(unis);
  const w = useT(places);
  const { u, set, flip } = useDraft();
  const put = (sources: Source[]) => set((d) => ({ ...d, sources }));
  const add = () => {
    put([...u.sources, { url: '', title: '', official: true }]);
    flip(`sources[${u.sources.length}]`, true);
  };
  return (
    <div className="stack g20">
      <p className="muted">{t('sources_text')}</p>
      {u.sources.length > 0 && (
        <ul className="un-items" aria-label={w('sources')}>
          {u.sources.map((s, i) => {
            const at = `sources[${i}]`;
            const change = (x: Partial<Source>) => put(u.sources.map((y, k) => (k === i ? { ...y, ...x } : y)));
            return (
              <Item key={i} path={at} title={s.title || t('source')} sub={s.url && siteOf(s.url)} mark={!s.official && <Tag>{w('not_official')}</Tag>} drop={t('source_drop')} onDrop={() => put(u.sources.filter((_, k) => k !== i))}>
                <Line path={`${at}.url`} label={t('l_url')} type="url" inputMode="url" placeholder="https://" value={s.url} onChange={(url) => change({ url })} />
                {isLink(s.url) && <Btn kind="line" size="s" icon="arrow-up-right" href={s.url.trim()} className="un-self">{t('source_open')}</Btn>}
                <Line path={`${at}.title`} label={t('l_source_title')} hint={t('h_source_title')} value={s.title} onChange={(title) => change({ title })} maxLength={200} />
                <One
                  path={`${at}.official`} label={t('l_official')} value={s.official ? 'yes' : 'no'} onChange={(v) => change({ official: v === 'yes' })}
                  options={[{ value: 'yes', label: t('official') }, { value: 'no', label: t('not_official') }]}
                />
              </Item>
            );
          })}
        </ul>
      )}
      <At path="sources">{(error) => <><Btn kind="line" icon="plus" className="un-self" onClick={add}>{t('add_source')}</Btn>{error && <p className="field-error">{error}</p>}</>}</At>
    </div>
  );
}
