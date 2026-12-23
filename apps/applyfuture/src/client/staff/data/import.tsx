// Draft files (catalog/FORMAT.md) into the catalog: what is in each, what is wrong with it, and what became of it.
import { useRef, useState } from 'react';
import type { Text3 } from '../../../shared/names';
import type { DataImport, DataPlace } from '../../../shared/types';
import { api, qs } from '../../api';
import { useMe } from '../../context';
import { useAction, useGet } from '../../data';
import { useDrop } from '../../papers/drop';
import { Link } from '../../router';
import { Banner, Btn, CopyBtn, ErrorLine, Facts, Flag, Fold, Icon, IconBtn, Page, Tag, Tick } from '../../ui/kit';
import { spoken } from '../../ui/spoken';
import { Tile } from '../../ui/tile';
import { hostOf, useWords } from './facts';
import { readFile, sizeOf, wrongOf, type FileRead, type Wrong } from './institution/file';
import { settle } from './institution/publish';
import { deskOf } from './institution/way';
import { useDataDesk } from './lists/country';

interface Chosen {
  /** The name of the file: one that was corrected and is chosen again takes the place of the first. */
  name: string;
  read: FileRead;
  /** What the server found that cannot be seen in the file itself. */
  told: string[];
  done?: DataImport;
  error?: unknown;
}

export default function Import() {
  const { t } = useWords();
  const [files, setFiles] = useState<Chosen[]>([]);
  const [by, setBy] = useState<'ai' | 'staff'>('ai');
  const { busy, run } = useAction();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const known = useDataDesk().data?.countries;

  const take = async (chosen: File[]) => {
    if (busy) return;
    const some = await Promise.all(chosen.map(async (x): Promise<Chosen> => ({ name: x.name, read: readFile(await x.text().catch(() => '')), told: [] })));
    setFiles((old) => [...old.filter((x) => !some.some((y) => y.name === x.name)), ...some]);
  };
  const over = useDrop((dropped) => void take(dropped));
  const set = (name: string, what: Partial<Chosen>) => setFiles((old) => old.map((x) => (x.name === name ? { ...x, ...what } : x)));

  const problemsOf = (x: Chosen) => {
    const { country } = x.read.draft ? (x.read.kind === 'country' ? x.read.draft : x.read.draft.institution) : {};
    const strange = !!known && !!country && !known.some((c) => c.code === country) && !x.read.problems.some((p) => p.startsWith('country:'));
    return [...new Set([...x.read.problems, ...(strange ? ['country:unknown'] : []), ...x.told])];
  };
  const ready = files.filter((x) => !x.done && !problemsOf(x).length);
  /** One after the other: two files may be about the same institution. */
  const bring = async () => {
    // The button goes away with what it did: whoever pressed it goes on at the first file that came in.
    const first = list.current?.children[files.indexOf(ready[0])] as HTMLElement | undefined;
    await run(async () => {
      for (const { name, read } of ready) {
        set(name, { error: undefined });
        try {
          const done = await api<DataImport>('POST', '/data/import', { file: read.raw, by });
          set(name, done.problems.length ? { told: done.problems } : { done });
        } catch (error) {
          set(name, { error });
        }
      }
      await settle();
    });
    first?.focus();
  };

  const choose = (label: 'im_choose' | 'im_more') => (
    <Btn kind={label === 'im_choose' ? 'main' : 'line'} icon="folder-simple" disabled={busy} onClick={() => input.current!.click()}>{t(label)}</Btn>
  );
  return (
    <Page title={t('im_title')} back="/staff/data" lead={t('im_lead')}>
      <input
        ref={input} type="file" accept=".json,application/json" multiple hidden
        onChange={(e) => {
          void take([...e.target.files!]);
          // The same file may be chosen again once it is corrected.
          e.target.value = '';
        }}
      />
      {files.length ? (
        <div className={over ? 'stack g20 di-files over' : 'stack g20 di-files'} ref={list}>
          {files.map((x) => <OneFile key={x.name} file={x} problems={problemsOf(x)} busy={busy} alone={files.length === 1} onLeave={() => setFiles((old) => old.filter((y) => y.name !== x.name))} />)}
          {ready.length > 0 && (
            <Tick checked={by === 'staff'} onChange={(on) => setBy(on ? 'staff' : 'ai')}>{t('im_staff')}</Tick>
          )}
          <div className="cluster">
            {ready.length > 0 && <Btn icon="upload-simple" busy={busy} onClick={() => void bring()}>{ready.length > 1 ? t('im_bring_all', { n: ready.length }) : t('im_bring')}</Btn>}
            {choose('im_more')}
          </div>
        </div>
      ) : (
        <div className={over ? 'drop di-drop over' : 'drop di-drop'}>
          <div className="di-by-mouse"><Icon name="upload-simple" size={32} /><p>{t('im_drop')}</p></div>
          {choose('im_choose')}
          <p className="small muted">{t('im_format')}</p>
        </div>
      )}
    </Page>
  );
}

function OneFile({ file: { name, read, done, error }, problems, busy, alone, onLeave }: { file: Chosen; problems: string[]; busy: boolean; alone: boolean; onLeave: () => void }) {
  const { t, f } = useWords();
  const place = read.kind === 'institution' ? read.draft.institution : undefined;
  const country = (read.kind === 'country' ? read.draft.country : place?.country) as string | undefined;
  const there = useGet<{ institutions: DataPlace[] }>(place && country ? `/data/institutions${qs({ country })}` : null).data?.institutions.find((x) => x.slug === place!.slug);
  const title = read.kind === 'country' ? country && f.country(country) : (place?.name as string);
  return (
    <section className="panel di-file" tabIndex={-1} aria-label={name}>
      <div className="di-file-head">
        {read.kind === 'institution' ? <Tile word={String(place!.slug ?? name)} size={48} /> : <Icon name={read.kind ? 'globe' : 'file-text'} size={32} />}
        <div className="stack g4">
          <h2 className="h3">{title || name}</h2>
          {place?.name_local && <p lang={spoken(place.country as string)}>{place.name_local as string}</p>}
          {place && country && <p className="di-where"><Flag country={country} />{[place.city, f.country(country)].filter(Boolean).join(', ')}{!!place.demo && <Tag>DEMO</Tag>}</p>}
          {title && <p className="small muted">{name}</p>}
        </div>
        {!busy && !done && <IconBtn icon="x" label={t('im_leave_out', { x: name })} onClick={onLeave} />}
      </div>
      {read.kind && !done && <Holds read={read} there={there} />}
      {problems.length > 0 && <Problems read={read} problems={problems} />}
      <ErrorLine error={error} />
      {done && <Result done={done} country={read.kind === 'country' ? country : undefined} alone={alone} />}
    </section>
  );
}

/** What is in the file. */
function Holds({ read, there }: { read: FileRead & { kind: 'institution' | 'country' }; there: DataPlace | undefined }) {
  const { t, f } = useWords();
  const admin = useMe()?.role === 'admin';
  const { facts, unsaid, from, to } = sizeOf(read);
  const pages = Object.values(read.draft.sources);
  const programs = read.kind === 'institution' ? read.draft.programs : [];
  const list = read.kind === 'country' ? read.draft.list : null;
  return (
    <>
      {read.kind === 'institution' && <p>{there ? <>{t('im_known')} <Link className="link" to={deskOf(there.id)}>{t('im_to')}</Link></> : t('im_new')}</p>}
      <Facts
        items={[
          [t(read.kind === 'country' ? 'all_country_visa_rules' : 'im_facts'), f.num(facts)],
          [t('im_unsaid'), unsaid > 0 && f.num(unsaid)],
          [t('f_list_name'), list && <>{list.name}{!admin && <><br /><small className="muted">{t('im_list_admin')}</small></>}</>],
          [t('f_list_count'), list && f.num(list.count)],
          [t('im_days'), from && (from === to ? f.day(from) : `${f.day(from)} – ${f.day(to!)}`)],
        ]}
      />
      <div>
        {programs.length > 0 && (
          <Fold title={`${t('all_programs')}: ${f.num(programs.length)}`}>
            <ul className="di-names">{programs.map((p, n) => <li key={n}>{f.text(p.row.name as Text3 | null) || t('im_nth_program', { n: n + 1 })}</li>)}</ul>
          </Fold>
        )}
        {pages.length > 0 && (
          <Fold title={`${t('i_pages_list')}: ${f.num(pages.length)}`}>
            <ul className="di-names">
              {pages.map((s, n) => <li key={n}>{s.url ? <a className="link" href={s.url as string} target="_blank" rel="noreferrer">{(s.title as string) || (s.url as string)}</a> : (s.title as string)}{!!s.url && <small className="muted">{hostOf(s.url as string)}</small>}</li>)}
            </ul>
          </Fold>
        )}
      </div>
    </>
  );
}

/** So many are read; more of them mean that the file is written anew. */
const ENOUGH = 12;
function Problems({ read, problems }: { read: FileRead; problems: string[] }) {
  const words = useWords();
  const { t } = words;
  const [all, setAll] = useState(false);
  const some = (all ? problems : problems.slice(0, ENOUGH)).map((code) => wrongOf(code, read, words));
  if (!read.kind) return <Banner tone="bad">{some[0].text}</Banner>;
  const places = new Map<string, Wrong[]>();
  for (const x of some) places.set(x.where, [...(places.get(x.where) ?? []), x]);
  return (
    <Banner tone="bad" title={t('im_problems', { n: problems.length })} action={<CopyBtn kind="line" text={problems.join('\n')}>{t('im_copy')}</CopyBtn>}>
      <p>{t('im_problems_text')}</p>
      <ul className="di-wrongs">
        {[...places].map(([where, list]) => (
          <li key={where}>
            {where && <b>{where}</b>}
            {list.map((x) => <p key={x.code}>{x.field && `${x.field}: `}{x.text}</p>)}
          </li>
        ))}
      </ul>
      {problems.length > some.length && <button type="button" className="link" onClick={() => setAll(true)}>{t('show_all')}</button>}
    </Banner>
  );
}

/** What became of it, and where one goes on. */
function Result({ done, country, alone }: { done: DataImport; country: string | undefined; alone: boolean }) {
  const { t, f } = useWords();
  const some = done.added + done.changed > 0;
  // Of several files none is the one to go on with.
  const kind = alone ? 'main' : 'line';
  return (
    <Banner
      tone={some ? 'ok' : 'plain'} title={t(some ? 'im_done' : 'im_nothing')}
      action={country ? <Btn kind={kind} size="s" to={`/staff/data/${country}?part=visa`}>{t('i_to_country')}</Btn> : <Btn kind={kind} size="s" to={deskOf(done.id!)}>{t(some ? 'im_go' : 'im_to')}</Btn>}
    >
      <Facts items={(['added', 'changed', 'same', 'kept'] as const).map((k) => [t(`im_${k}`), done[k] > 0 && f.num(done[k])])} />
    </Banner>
  );
}
