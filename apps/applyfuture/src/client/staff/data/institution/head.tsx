// Which institution it is and how it stands with students; while they do not see it, what is missing and where one goes on.
import type { ReactNode } from 'react';
import { tashkentToday } from '../../../../shared/dates';
import { useT } from '../../../context';
import { program } from '../../../i18n/program';
import { Link } from '../../../router';
import { Btn, Flag, Icon, Tag } from '../../../ui/kit';
import { spoken } from '../../../ui/spoken';
import { Tile } from '../../../ui/tile';
import { AddFact, AutoCount, isAutoOnly, isOpen, keyOf, useDesk } from '../facts';
import { PlaceMark, stateOf } from '../lists/place';
import { usePublishing } from './publish';
import { deskOf, needsOf, NOWHERE, type Need } from './way';

export function Head() {
  const { institution, facts, words: { t, f } } = useDesk();
  const kind = useT(program);
  const { admin, busy, hide } = usePublishing();
  const { place, blocks, reports } = institution!;
  const state = stateOf(place, !blocks.includes('country'));
  const waiting = facts.filter(isOpen);
  const auto = facts.filter(isAutoOnly).length;
  const old = waiting.filter((x) => x.state !== 'draft').length;
  return (
    <div className="di-head">
      <Tile word={place.slug} size={64} plain={!place.active} />
      <div className="di-who">
        {place.name_local && <p className="h3" lang={spoken(place.country)}>{place.name_local}</p>}
        <p>{kind(place.kind ? `i_${place.kind}_${place.type}` : `i_${place.type}`)}{place.demo && <> <Tag>DEMO</Tag></>}</p>
        <p className="di-where"><Flag country={place.country} />{place.city}, {f.country(place.country)}</p>
      </div>
      <div className="di-stand">
        <PlaceMark state={state} />
        {/* One that is published and not seen says so in its mark. */}
        {state !== 'unseen' && <p>{t(place.active ? 'i_seen' : 'i_unseen')}{place.active && place.checked_at && ` ${t('i_oldest', { day: f.day(place.checked_at) })}`}</p>}
        {facts.length > 0 && (waiting.length > 0 || !auto) && <p>{!waiting.length ? t('facts_none') : old ? t('i_left_old', { n: waiting.length, m: old }) : t('facts_left', { n: waiting.length })}</p>}
        {auto > 0 && <p><AutoCount n={auto} /></p>}
        {/* On a phone their tab is out of sight. */}
        {reports.length > 0 && <Link className="link" to={deskOf(place.id, { view: 'reports' })}>{t('i_reports_wait', { n: reports.length })}</Link>}
        {place.state === 'published' && (
          <div className="cluster">
            {/* Nobody finds anything at this address before that. */}
            {place.active && <Btn kind="line" size="s" icon="eye" to={`/u/${place.slug}`}>{t('i_as_students')}</Btn>}
            {admin && <Btn kind="quiet" size="s" icon="eye-slash" busy={busy} onClick={() => void hide()}>{t(place.active ? 'i_hide' : 'i_unpublish')}</Btn>}
          </div>
        )}
      </div>
    </div>
  );
}

/** Before students see it: what is missing, the most basic first, and the last press, which is an administrator's. */
export function useSteps(): { key: Need['key'] | 'publish'; title: string; text: string; way?: ReactNode }[] {
  const { institution, words: { t, f } } = useDesk();
  const x = institution!;
  const { place } = x;
  const { admin, ready, busy, publish } = usePublishing();
  if (place.active) return [];
  const day = (need: Need, k: 'checked' | 'until') => f.day(k === 'checked' ? need.fact!.checked_at : (need.fact!.row.valid_until as string));

  const text = (need: Need) =>
    need.key === 'country' ? t(admin ? 'i_country_admin' : 'i_country_staff', { country: f.country(place.country) })
    : need.key === 'programs' ? t(need.why === 'draft' ? 'i_programs_draft' : 'i_programs_none', { n: need.n })
    : need.why === 'old' ? t('i_accreditation_old', { day: day(need, 'checked') })
    : need.why === 'over' ? t('i_accreditation_over', { day: day(need, 'until') })
    : t(`i_accreditation_${need.why as 'none' | 'draft' | 'marked' | 'unsaid'}`);
  const way = (need: Need) =>
    need.key === 'country' ? <Btn size="s" kind="line" to={`/staff/data/${place.country}`}>{t('i_to_country')}</Btn>
    : need.fact ? <Btn size="s" kind="line" to={deskOf(place.id, { source: String(need.fact.source_id ?? NOWHERE), fact: keyOf(need.fact) })}>{t('i_compare')}</Btn>
    : <AddFact tables={[need.key === 'programs' ? 'programs' : 'accreditations']} />;

  return [
    ...needsOf(x, tashkentToday()).map((need) => ({ key: need.key, title: t(`i_need_${need.key}`), text: text(need), way: way(need) })),
    ...(place.state === 'published' ? [] : [{
      key: 'publish' as const, title: t(place.state === 'hidden' ? 'i_need_again' : 'i_need_publish'),
      text: t(`i_publish_${ready ? 'ready' : 'wait'}_${admin ? 'admin' : 'staff'}`),
      way: admin && ready && <Btn size="s" icon="check" busy={busy} onClick={() => void publish()}>{t(place.state === 'hidden' ? 'i_again' : 'i_publish')}</Btn>,
    }]),
  ];
}
export function Steps() {
  const { institution, words: { t } } = useDesk();
  const { place } = institution!;
  const { ready } = usePublishing();
  const steps = useSteps();
  if (place.active) return null;
  const out = place.state === 'published';
  /** Something it had is gone. A country that is not open yet is nothing to worry about. */
  const lost = out && !ready;
  return (
    <section className={lost ? 'panel di-steps warn' : 'panel di-steps'} aria-labelledby="di-steps">
      <h2 className="h3" id="di-steps">{lost && <Icon name="warning/fill" size={22} />}{t(out ? 'i_lost' : 'i_before')}</h2>
      <ol className="todo">
        {steps.map((s) => (
          <li key={s.key}><div className="todo-body"><b>{s.title}</b><span className="muted">{s.text}</span>{s.way}</div></li>
        ))}
      </ol>
    </section>
  );
}
