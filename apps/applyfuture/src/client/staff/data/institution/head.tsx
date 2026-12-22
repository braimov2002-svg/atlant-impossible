// Which institution it is and how it stands with students; while they do not see it, what is missing and where one goes on.
import type { ReactNode } from 'react';
import { tashkentToday } from '../../../../shared/dates';
import type { DataPlace } from '../../../../shared/types';
import { useT } from '../../../context';
import { program } from '../../../i18n/program';
import type { IconName } from '../../../ui/icons';
import { Btn, Flag, Icon, Mark, Tag, type Tone } from '../../../ui/kit';
import { Tile } from '../../../ui/tile';
import { AddFact, keyOf, useDesk } from '../facts';
import { usePublishing } from './publish';
import { deskOf, needsOf, NOWHERE, type Need } from './way';

const STATES: Record<DataPlace['state'], [Tone, IconName]> = { draft: ['warn', 'pencil-simple'], published: ['ok', 'check-circle'], hidden: ['off', 'eye-slash'] };

export function Head() {
  const { institution, words: { t, f } } = useDesk();
  const kind = useT(program);
  const { place } = institution!;
  const [tone, icon] = place.state === 'published' && !place.active ? (['warn', 'eye-slash'] as const) : STATES[place.state];
  return (
    <div className="di-head">
      <Tile word={place.slug} size={64} plain={!place.active} />
      <div className="di-who">
        {place.name_local && <p className="h3" lang="und">{place.name_local}</p>}
        <p>{kind(place.kind ? `i_${place.kind}_${place.type}` : `i_${place.type}`)}{place.demo && <> <Tag tone="warn">DEMO</Tag></>}</p>
        <p className="di-where"><Flag country={place.country} />{place.city}, {f.country(place.country)}</p>
      </div>
      <div className="di-stand">
        <Mark tone={tone} icon={icon}>{t(`i_${place.state}`)}</Mark>
        <p className="small">
          {t(place.active ? 'i_seen' : 'i_unseen')}{place.active && place.checked_at && ` ${t('i_oldest', { day: f.day(place.checked_at) })}`}
        </p>
        {/* Anybody else finds nothing at this address. */}
        {place.active && <Btn kind="line" size="s" icon="eye" to={`/u/${place.slug}`}>{t('i_as_students')}</Btn>}
      </div>
    </div>
  );
}

/** Before students see it: what is missing, the most basic first, and the last press, which is an administrator's. */
export function Steps() {
  const desk = useDesk();
  const { institution, words: { t, f } } = desk;
  const x = institution!;
  const { place } = x;
  const { admin, ready, busy, publish } = usePublishing();
  if (place.active) return null;
  const out = place.state === 'published';
  const day = (need: Need, k: 'checked' | 'until') => f.day(k === 'checked' ? need.fact!.checked_at : (need.fact!.row.valid_until as string));

  const text = (need: Need) =>
    need.key === 'country' ? t(admin ? 'i_country_admin' : 'i_country_staff', { country: f.country(place.country) })
    : need.key === 'programs' ? t(need.why === 'draft' ? 'i_programs_draft' : 'i_programs_none', { n: need.n })
    : need.why === 'old' ? t('i_accreditation_old', { day: day(need, 'checked') })
    : need.why === 'over' ? t('i_accreditation_over', { day: day(need, 'until') })
    : t(`i_accreditation_${need.why as 'none' | 'draft' | 'unsaid'}`);
  const way = (need: Need) =>
    need.key === 'country' ? <Btn size="s" kind="line" to={`/staff/data/${place.country}`}>{t('i_to_country')}</Btn>
    : need.fact ? <Btn size="s" kind="line" to={deskOf(place.id, { source: String(need.fact.source_id ?? NOWHERE), fact: keyOf(need.fact) })}>{t('i_compare')}</Btn>
    : <AddFact tables={[need.key === 'programs' ? 'programs' : 'accreditations']} />;

  const steps: { key: string; title: string; text: string; way?: ReactNode }[] = [
    ...needsOf(x, tashkentToday()).map((need) => ({ key: need.key, title: t(`i_need_${need.key}`), text: text(need), way: way(need) })),
    ...(out ? [] : [{
      key: 'publish', title: t(place.state === 'hidden' ? 'i_need_again' : 'i_need_publish'),
      text: t(`i_publish_${ready ? 'ready' : 'wait'}_${admin ? 'admin' : 'staff'}`),
      way: admin && ready && <Btn size="s" icon="check" busy={busy} onClick={() => void publish()}>{t(place.state === 'hidden' ? 'i_again' : 'i_publish')}</Btn>,
    }]),
  ];
  return (
    <section className={out ? 'panel di-steps warn' : 'panel di-steps'} aria-labelledby="di-steps">
      <h2 className="h3" id="di-steps">{out && <Icon name="warning/fill" size={22} />}{t(out ? 'i_lost' : 'i_before')}</h2>
      <ol className="todo">
        {steps.map((s) => (
          <li key={s.key}><div className="todo-body"><b>{s.title}</b><span className="muted">{s.text}</span>{s.way}</div></li>
        ))}
      </ol>
    </section>
  );
}
