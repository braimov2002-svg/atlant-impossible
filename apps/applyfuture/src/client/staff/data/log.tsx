// Who opened, confirmed or changed what in the catalog, and when: students rely on it, so nothing changes without a trace.
import { useRef, useState } from 'react';
import { addDays, tashkentToday } from '../../../shared/dates';
import type { DataLine, DataPlace } from '../../../shared/types';
import { api, qs } from '../../api';
import { useApp } from '../../context';
import { useAction, useGet } from '../../data';
import { line } from '../../places/words';
import { Link, setQuery, useRoute } from '../../router';
import { Btn, Empty, ErrorLine, Flag, Page, Select, Show } from '../../ui/kit';
import { hourOf } from '../people/when';
import { useInstitution, useWords } from './facts';
import { deskOf } from './institution/way';
import { useDataDesk, useLand } from './lists/country';
import { byDay, byProgram, Details, isGone, tellOf, type Deed } from './lists/deeds';

export default function Log() {
  const { t, f } = useWords();
  const { lang } = useApp();
  const { query } = useRoute();
  const institution = Number(query.get('institution')) || undefined;
  const asked = query.get('country');
  // From the page of an institution one comes without the country.
  const own = useInstitution(institution && !asked ? String(institution) : null).data?.place.country;
  const country = asked ?? own ?? '';
  const countries = useDataDesk().data?.countries ?? [];
  const places = useGet<{ institutions: DataPlace[] }>(country ? `/data/institutions?country=${country}` : null).data?.institutions ?? [];
  return (
    <Page title={t('dl_log')} back="/staff/data" lead={t('dl_log_why')}>
      <div className="stack g24">
        {countries.length > 0 && (
          <div className="dl-filter">
            <Select
              label={t('countries')} empty={t('dl_every_country')} value={country} onChange={(c) => setQuery({ country: c, institution: null })}
              options={countries.map((c) => ({ value: c.code, label: f.text(c.name) })).sort((a, b) => a.label.localeCompare(b.label, lang))}
            />
            {places.length > 0 && (
              <Select label={t('institutions')} empty={t('dl_every_place')} value={institution ? String(institution) : ''} onChange={(id) => setQuery({ country, institution: id })} options={places.map((x) => ({ value: String(x.id), label: x.name }))} />
            )}
          </div>
        )}
        <List key={`${country} ${institution}`} country={country} institution={institution} />
      </div>
    </Page>
  );
}

interface Answer { lines: DataLine[]; more: boolean }

function List({ country, institution }: { country: string; institution: number | undefined }) {
  const { t, f } = useWords();
  const path = (before?: number) => `/data/log${qs(institution ? { institution, before } : { country, before })}`;
  const q = useGet<Answer>(path());
  const { busy, error, run } = useAction();
  const [older, setOlder] = useState<boolean | null>(null);
  const known = useRef(new Map<number, DataLine>()).current;
  const add = (lines: DataLine[]) => lines.forEach((x) => known.set(x.id, x));
  if (q.data) add(q.data.lines);
  const lines = [...known.values()].sort((a, b) => b.id - a.id);
  const next = () =>
    run(async () => {
      const d = await api<Answer>('GET', path(lines.at(-1)!.id));
      add(d.lines);
      setOlder(d.more);
    });
  const today = tashkentToday();
  return (
    <Show q={q} lines={10}>
      {({ more }) => (!lines.length ? <Empty icon="list-magnifying-glass" title={t('dl_log_none')}>{t('dl_log_none_text')}</Empty> : (
        <div className="stack g24">
          {byDay(lines).map(([day, runs]) => (
            <section key={day} className="stack g20">
              <h2 className="h2">{f.upper(`${day === today ? `${t('today')}, ` : day === addDays(today, -1) ? `${t('yesterday')}, ` : ''}${f.day(day)}`)}</h2>
              {runs.map(({ key, first, deeds }) => (
                <div key={key}>
                  {!institution && <h3 className="h3 dl-wave"><Where line={first} alone={!!country} /></h3>}
                  <ul className="dl-log">{deeds.map((deed) => <Line key={deed.at(-1)!.id} deed={deed} />)}</ul>
                </div>
              ))}
            </section>
          ))}
          <ErrorLine error={error} />
          {(older ?? more) && <div><Btn kind="line" busy={busy} onClick={() => void next()}>{t('dl_log_older')}</Btn></div>}
        </div>
      ))}
    </Show>
  );
}

/** Which institution, or which country: it stands once above what was done there. `alone`: the lines are all of one country. */
function Where({ line: x, alone }: { line: DataLine; alone: boolean }) {
  const { t, f } = useWords();
  const land = useLand();
  const country = x.country && <><Flag country={x.country} />{land(x.country)}</>;
  if (!x.institution && !isGone(x)) return x.country ? <Link className="dl-name" to={`/staff/data/${x.country}`}>{country}</Link> : null;
  return (
    <span className="dl-at">
      {x.institution ? <Link className="dl-name" to={deskOf(x.institution.id)}>{x.institution.name}</Link> : <span className="muted">{f.upper(t('dl_gone'))}</span>}
      {!alone && <span className="dl-land">{country}</span>}
    </span>
  );
}

function Line({ deed }: { deed: Deed }) {
  const w = useWords();
  const [x] = deed;
  const { text, notes } = tellOf(deed, w);
  const [from, at] = [hourOf(deed.at(-1)!.at), hourOf(x.at)];
  const small = line([...notes, from !== at && `${from}\u00a0– ${at}`]);
  return (
    <li>
      <time dateTime={`${x.at.replace(' ', 'T')}Z`}>{at}</time>
      <b>{x.by ?? w.t(byProgram(x) ? 'dl_program' : 'dl_nobody')}</b>
      <div className="dl-deed">{text}{small && <small>{small}</small>}<Details deed={deed} /></div>
    </li>
  );
}
