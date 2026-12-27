// Where what they want is not in the catalogue: which wish it is, what is there instead, and one press to look without it.
import type { RefObject } from 'react';
import type { Profile } from '../../shared/profile';
import type { CountryInfo } from '../../shared/catalog';
import type { LevelWays } from '../../shared/ways';
import { useErrorText, useFmt, useT } from '../context';
import type { Answers } from '../guest';
import { way } from '../i18n/way';
import { awaited } from '../study/countries';
import { toast } from '../ui/float';
import { Banner, Btn } from '../ui/kit';
import type { Chip } from './facts';
import type { MyWay } from './use';
import { useChipText } from './words';

export interface Shut {
  /** Wanted countries without a single checked institution. */
  lands: Chip[];
  /** The wishes that leave nothing at this level; each can be taken away. */
  wishes: Chip[];
}
/** What of the wishes keeps the list empty. */
export function shutOf(chips: Chip[], countries: CountryInfo[], level: Pick<LevelWays, 'universities'>): Shut {
  const open = new Set(countries.filter((k) => !awaited(k)).map((k) => k.code));
  const lands = chips.filter((c) => c.is === 'country' && !open.has(c.country));
  return { lands, wishes: level.universities ? [] : chips.filter((c) => (c.is === 'country' && !lands.includes(c)) || c.is === 'field' || c.is === 'teach') };
}
/** Their answers without these wishes. */
export function without(chips: Chip[], { goals }: Profile): Answers {
  const gone = (is: Chip['is'], x: string) => chips.some((c) => c.is === is && (c.is === 'country' ? c.country : c.is === 'field' ? c.field : c.is === 'teach' ? c.lang : '') === x);
  return { goals: { countries: goals.countries.filter((x) => !gone('country', x)), fields: goals.fields.filter((x) => !gone('field', x)), teach: goals.teach.filter((x) => !gone('teach', x)) } };
}

export function Choices({ me, level, head }: { me: MyWay; level: LevelWays; head: RefObject<HTMLHeadingElement | null> }) {
  const t = useT(way);
  const f = useFmt();
  const errorText = useErrorText();
  const { chip } = useChipText();
  const countries = me.catalog?.countries ?? [];
  const { lands, wishes } = shutOf(me.chips, countries, level);
  if (level.universities && !lands.length) return null;
  const name = (c: Chip) => chip(c, me.profile);
  const drop = (list: Chip[]) => void me.tell(without(list, me.profile)).then(() => requestAnimationFrame(() => head.current?.focus()), (e: unknown) => toast(errorText(e), { tone: 'bad' }));
  const names = lands.map(name).join(', ');
  const btn = (list: Chip[], label: string, main = false) => <Btn key={label} kind={main ? 'soft' : 'line'} onClick={() => drop(list)}>{label}</Btn>;
  const all = [...lands, ...wishes];
  return (
    <Banner
      tone="warn"
      title={lands.length ? t('not_open', { x: names }) : t('none')}
      action={(
        <>
          {lands.length > 0 && btn(lands, t('without', { x: names }), true)}
          {wishes.map((c) => btn([c], t('without', { x: name(c) })))}
          {all.length > 1 && wishes.length > 0 && btn(all, t('without_all'))}
        </>
      )}
    >
      {lands.length
        ? t(level.universities ? 'not_open_rest' : 'not_open_text', { x: countries.filter((k) => !awaited(k)).map((k) => f.country(k.code)).join(', ') })
        : wishes.length > 0 && t('none_text', { x: wishes.map(name).join(', ') })}
    </Banner>
  );
}
