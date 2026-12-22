// The numbers of one university next to the pages they come from: «correct, I checked».
import { useEffect, useRef } from 'react';
import type { University } from '../../../shared/catalog';
import { tashkentToday } from '../../../shared/dates';
import { api } from '../../api';
import { useFmt, useT } from '../../context';
import { invalidate, put, useAction, useGet } from '../../data';
import { places } from '../../i18n/places';
import { unis } from '../../i18n/universities';
import { Sources } from '../../places/facts';
import { useRoute } from '../../router';
import { Sheet, toast } from '../../ui/float';
import { Btn, ErrorLine, Facts, Section, Show } from '../../ui/kit';
import { tidy } from './draft';
import type { UniLine } from './list';
import { useSay } from './say';
import { siteOf } from './sources';
import '../../css/places.css'; // Sources

/** What GET /admin/universities/:id answers. */
export interface UniFile { id: number; active: boolean; data: University; updated_at: string; edited_by: { id: number; name: string } | null }
export const fileOf = (id: number) => `/admin/universities/${id}`;
/** After any change: the lists, the open pages and what students see are read again. */
export const refresh = () => invalidate('/admin/universities', '/catalog', '/staff');

/** `left`: how many come after this one. */
export function Check({ id, name, left, onNext, onClose }: { id: number; name: string; left: number; onNext: () => void; onClose: () => void }) {
  const t = useT(unis);
  const f = useFmt();
  const q = useGet<UniFile>(fileOf(id));
  const act = useAction();
  const editor = `/staff/catalog/${id}`;
  const here = useRoute().path === editor;
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => void top.current?.scrollIntoView({ block: 'end' }), [id]);
  const yes = async () => {
    const done = await act.run(() => api<{ checked_at: string }>('POST', `/staff/universities/${id}/checked`, { was: q.data!.updated_at }));
    // Perhaps a colleague has changed it while it was being compared: then the new numbers come.
    if (!done) return void refresh();
    put<{ universities: UniLine[] }>('/admin/universities', (old) => old && { universities: old.universities.map((u) => (u.id === id ? { ...u, checked_at: done.checked_at, checked_by: 'staff' } : u)) });
    refresh();
    toast(t('q_done', { name }));
    onNext();
  };
  return (
    <Sheet
      wide title={t('q_title', { name })} onClose={onClose}
      foot={(
        <>
          <Btn kind="quiet" icon="pencil-simple" className="un-wrong" {...(here ? { onClick: onClose } : { to: editor })}>{t('q_wrong')}</Btn>
          {left > 0 && <Btn kind="line" onClick={() => { act.clear(); onNext(); }}>{t('q_skip')}</Btn>}
          <Btn icon="check" busy={act.busy} disabled={!q.data} onClick={yes}>{t('check')}</Btn>
        </>
      )}
    >
      <div ref={top} />
      <Show q={q} lines={8}>
        {({ data }) => (
          <div className="stack g24">
            <div className="stack g12">
              <p className="prose">{t('q_text')} {t('q_says', { day: f.day(tashkentToday()) })}</p>
              <div className="cluster"><Btn kind="line" size="s" icon="arrow-up-right" href={data.website}>{siteOf(data.website)}</Btn>{left > 0 && <span className="muted">{t('q_left', { n: left })}</span>}</div>
            </div>
            <div className="un-compare"><Numbers u={data} /><Sources u={{ ...data, id }} /></div>
            <div className="un-failed"><ErrorLine error={act.error} /></div>
          </div>
        )}
      </Show>
    </Sheet>
  );
}

function Numbers({ u }: { u: University }) {
  const t = useT(unis);
  const w = useT(places);
  const f = useFmt();
  const say = useSay();
  if (!u.programs.length) return <p className="muted">{w('no_ways')}</p>;
  return (
    <div className="stack g32">
      {tidy(u).programs.map((p) => {
        const sum = say.sum(p);
        return (
          <Section key={p.code} title={f.text(p.name)}>
            <Facts
              items={[
                [w('dates'), p.intakes.length ? <ul>{p.intakes.map((n, i) => <li key={i}>{say.intake(n)}</li>)}</ul> : t('unknown')],
                [w('costs'), sum.costs || t('unknown')],
                [w('needs'), sum.needs || t('unknown')],
                [w('papers'), sum.papers || t('unknown')],
                [w('method'), sum.sending || t('unknown')],
              ]}
            />
          </Section>
        );
      })}
    </div>
  );
}
