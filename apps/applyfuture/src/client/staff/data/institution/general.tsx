// What an institution is: its names, its place, a few plain facts. And what is done with all of it at once:
// its file, its log, deleting it. (Publishing and hiding stand at the top of the page, in head.tsx.)
import { Fragment, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { cleanInstitution, type FactRow, type Raw } from '../../../../shared/facts';
import type { DataInstitution } from '../../../../shared/types';
import { api, ApiError } from '../../../api';
import { useAction } from '../../../data';
import { Sheet, toast, useUnsaved } from '../../../ui/float';
import { Banner, Btn, ErrorLine, Facts, Input, Section, stopAtWrong } from '../../../ui/kit';
import { spoken } from '../../../ui/spoken';
import { Cell, ChangeList, fieldsFor, hostOf, useDesk, type Control } from '../facts';
import { settle, usePublishing } from './publish';

export function General() {
  const { institution, words: { t, f, field, option } } = useDesk();
  const x = institution!;
  const { place } = x;
  const { admin, busy, remove } = usePublishing();
  const [editing, setEditing] = useState(false);
  const line = (k: string, value: ReactNode): [string, ReactNode] => [field('institutions', k), value];
  const link = (url: string, text = hostOf(url)) => <a className="link" href={url} target="_blank" rel="noreferrer">{text}</a>;
  return (
    <>
      <Section title={t('i_about')} action={<Btn kind="line" size="s" icon="pencil-simple" onClick={() => setEditing(true)}>{t('edit')}</Btn>}>
        <Facts
          items={[
            line('name', place.name), line('name_local', place.name_local && <span lang={spoken(place.country)}>{place.name_local}</span>), line('city', place.city),
            line('type', option('institutions', 'type', place.type)), line('kind', place.kind ? option('institutions', 'kind', place.kind) : t('unknown')),
            line('website', link(x.website)), line('qs_rank', x.qs_rank && (x.qs_url ? link(x.qs_url, f.num(x.qs_rank)) : f.num(x.qs_rank))),
            line('aliases', place.aliases.map((x, i) => <Fragment key={x}>{i > 0 && ', '}<span lang={/\p{sc=Cyrillic}/u.test(x) ? 'ru' : /\p{sc=Latin}/u.test(x) ? undefined : spoken(place.country)}>{x}</span></Fragment>)), line('about', x.about && f.text(x.about)), line('submit', option('institutions', 'submit', x.submit)),
            line('slug', `/u/${place.slug}`), [t('i_published_at'), x.published_at && f.day(x.published_at)],
          ]}
        />
      </Section>
      <Section title={t('i_file')}>
        <div className="di-side">
          <p>{t('i_file_text')}</p>
          <div className="cluster">
            <Btn kind="line" size="s" icon="download-simple" href={`/api/data/institutions/${place.id}/file`} download>{t('i_download')}</Btn>
            <Btn kind="line" size="s" icon="upload-simple" to="/staff/data/import">{t('i_newer')}</Btn>
          </div>
        </div>
      </Section>
      <Section title={t('i_log')}>
        <div className="di-side"><p>{t('i_log_text')}</p><div className="cluster"><Btn kind="line" size="s" icon="clipboard-text" to={`/staff/data/log?institution=${place.id}`}>{t('i_to_log')}</Btn></div></div>
      </Section>
      {admin && (
        <Section title={t('i_deleting')}>
          <div className="di-side">
            <p>{x.applications ? t('i_delete_used', { n: x.applications }) : t('i_delete_text')}</p>
            {!x.applications && <div className="cluster"><Btn kind="danger" size="s" icon="trash" busy={busy} onClick={() => void remove()}>{t('i_delete')}</Btn></div>}
          </div>
        </Section>
      )}
      {editing && <EditGeneral onClose={() => setEditing(false)} />}
    </>
  );
}

const rowOf = (x: DataInstitution): Raw => ({
  slug: x.place.slug, name: x.place.name, name_local: x.place.name_local, country: x.place.country, city: x.place.city, kind: x.place.kind, type: x.place.type, website: x.website,
  aliases: x.place.aliases, qs_rank: x.qs_rank, qs_url: x.qs_url, about: x.about, submit: x.submit, demo: x.place.demo,
});
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function EditGeneral({ onClose }: { onClose: () => void }) {
  const { institution, words: w, renew } = useDesk();
  const { t, field } = w;
  const x = institution!;
  /** As it is on the server, and since when. */
  const [base, setBase] = useState(() => ({ row: rowOf(x), was: x.updated_at }));
  const [typed, setTyped] = useState<Raw>({});
  const [tried, setTried] = useState(false);
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [told, setTold] = useState<string[]>([]);
  /** What a colleague has put into the fields I have changed as well. */
  const [clash, setClash] = useState<FactRow | null>(null);
  const { busy, error, run } = useAction();
  const body = useRef<HTMLFormElement>(null);

  const raw = { ...base.row, ...typed };
  const { row, problems } = cleanInstitution(raw);
  const before = cleanInstitution(base.row).row;
  const changed = Object.keys(row).filter((k) => !same(row[k], before[k]));
  const wrong = [...problems, ...told.filter((p) => !problems.includes(p))];
  const free = useUnsaved(changed.length > 0);
  const control: Control = {
    table: 'institutions', raw, near: [],
    set: (some) => {
      setTyped((old) => ({ ...old, ...some }));
      setTold((old) => old.filter((p) => !Object.keys(some).includes(p.split(':')[0])));
    },
    error: (k) => {
      const p = wrong.find((c) => c.startsWith(`${k}:`));
      return p && (tried || (left.has(k) && !p.endsWith(':required'))) ? w.problem('institutions', p, raw).text : undefined;
    },
    onLeft: (k) => setLeft((old) => new Set([...old, k])),
  };

  const save = () =>
    run(async () => {
      flushSync(() => setTried(true));
      if (stopAtWrong(body.current!) || problems.length) return;
      if (!changed.length) return onClose();
      const send = (was: string) => api('PATCH', `/data/institutions/${x.place.id}`, { was, ...Object.fromEntries(changed.map((k) => [k, row[k] ?? null])) });
      try {
        try {
          await send(base.was);
        } catch (e) {
          if (!(e instanceof ApiError && e.code === 'changed')) throw e;
          // Every fact that is confirmed moves the institution on. Only a change of these very fields is a clash.
          const now = (await renew()) as DataInstitution;
          const theirs = cleanInstitution(rowOf(now)).row;
          setBase({ row: rowOf(now), was: now.updated_at });
          if (changed.some((k) => !same(theirs[k], before[k]) && !same(theirs[k], row[k]))) return setClash(theirs);
          await send(now.updated_at);
        }
      } catch (e) {
        const listed = !(e instanceof ApiError) ? [] : e.code === 'slug_taken' ? ['slug:taken'] : Array.isArray(e.data?.problems) ? (e.data.problems as string[]) : [];
        if (!listed.length) throw e;
        flushSync(() => setTold(listed));
        return void stopAtWrong(body.current!);
      }
      await settle();
      toast(t('saved'), { tone: 'ok' });
      onClose();
    });
  // Links to its page are out in the world once it has been published.
  const fixed = !!x.published_at;
  return (
    <Sheet
      title={t('i_about')} onClose={() => void free().then((may) => may && onClose())} tall
      foot={<Btn type="submit" form="di-general" busy={busy}>{t('save')}</Btn>}
    >
      <form
        id="di-general" className="stack g20" noValidate ref={body}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {clash && (
          <Banner
            tone="warn" title={t('clash')}
            action={<><Btn size="s" kind="line" onClick={() => (setTyped({}), setClash(null))}>{t('clash_take')}</Btn><Btn size="s" kind="line" onClick={() => setClash(null)}>{t('clash_keep')}</Btn></>}
          >
            <p>{t('clash_text')}</p>
            <ChangeList changes={w.changes('institutions', clash, { ...clash, ...Object.fromEntries(changed.map((k) => [k, row[k]])) })} plain />
          </Banner>
        )}
        {/* Unlike a fact, it waits for nobody to confirm it. */}
        {x.place.active && <p>{t('i_about_now')}</p>}
        <div className="da-fields">
          <div className="da-fields-in">
            {fieldsFor('institutions', raw).filter((k) => k !== 'country' && k !== 'slug').map((k) => <Cell key={k} k={k} control={control} />)}
            {fixed ? <div className="whole"><Input label={field('institutions', 'slug')} hint={t('i_slug_fixed')} value={x.place.slug} onChange={() => {}} disabled /></div> : <Cell k="slug" control={control} />}
          </div>
        </div>
        <ErrorLine error={error} />
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
