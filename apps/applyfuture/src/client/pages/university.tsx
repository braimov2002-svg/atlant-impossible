// One institution: what it is, who has recognised it, and which of its programmes one can get into.
import type { ReactNode } from 'react';
import { todayIn } from '../../shared/dates';
import type { Found } from '../../shared/find';
import type { Group } from '../../shared/judge';
import type { CatalogUniversity } from '../../shared/types';
import type { PageProps } from '../app';
import { AutoNote, proofsOf } from '../auto';
import { useApp, useFmt, useT } from '../context';
import { program as words } from '../i18n/program';
import { Star, useSaved } from '../places/saved';
import { askAll } from '../program/answer';
import { Identity, Out, Outline, Sources, useInstitution } from '../program/facts';
import { roundsOf } from '../program/dates';
import { usePlace, type Here } from '../program/place';
import { Report } from '../program/report';
import { useSay } from '../say';
import { FoundList, FoundRow } from '../study/row';
import { Btn, Empty, Estimate, Facts, Page, Section, Show } from '../ui/kit';
import '../css/program.css';

export default function UniversityPage({ params: { slug } }: PageProps) {
  return <Institution key={slug} slug={slug} />;
}

function Institution({ slug }: { slug: string }) {
  const t = useT(words);
  const saved = useSaved();
  const here = usePlace(slug);
  const { u, place } = here;
  return (
    <Page title={u?.name ?? place?.name ?? t('i_university')} back="/study" actions={u && saved && <Star id={u.id} name={u.name} saved={saved} />}>
      {here.gone ? (
        <Empty icon="buildings" title={t('gone')} action={<Btn to="/study">{t('see_all')}</Btn>}>{t('gone_text')}</Empty>
      ) : (
        <Show q={{ data: here.list && u, error: here.error, loading: !here.error, reload: here.reload }} wait={<Outline />}>{(one) => <One u={one} here={here} />}</Show>
      )}
    </Page>
  );
}

function One({ u, here }: { u: CatalogUniversity; here: Here }) {
  const { user } = useApp();
  const t = useT(words);
  const f = useFmt();
  const staff = !!user && user.role !== 'student';
  const today = todayIn(here.catalog!.countries.find((c) => c.code === u.country)!.zone);
  const about = f.text(u.about);
  const proofs = [...u.programs.flatMap((p) => proofsOf({ ...p, intakes: roundsOf(p.intakes, today) })), ...u.accreditations.map((a) => a.proof)];
  const institution = useInstitution(u, today);
  return (
    <div className="pg">
      <Identity u={u} />
      <AutoNote proofs={proofs} />
      <div className="pg-frame">
        <div className="pg-side">
          {about && <p className="prose">{about}</p>}
          <Facts items={[
            ...institution,
            [t('f_site'), <Out href={u.website}>{new URL(u.website).hostname.replace(/^www\./, '')}</Out>],
          ]} />
          {staff && here.place && <div><Btn kind="line" icon="pencil-simple" to={`/staff/data/u/${here.place.id}`}>{t('staff_btn')}</Btn></div>}
        </div>
        <div className="pg-main">
          <Programmes u={u} list={here.list!} blank={!here.told} staff={staff} />
          <Sources u={u} proofs={proofs} today={today}>
            {!staff && <Report university={u.slug} program="" />}
          </Sources>
        </div>
      </div>
    </div>
  );
}

const GROUPS: Group[] = ['a', 'b', 'c', 'no'];
/** What they can get into comes first; to somebody we know nothing of, simply all there is. */
function Programmes({ u, list, blank, staff }: { u: CatalogUniversity; list: Found[]; blank: boolean; staff: boolean }) {
  const t = useT(words);
  const say = useSay();
  if (!list.length) return <Section title={t('programs')}><Empty icon="hourglass" title={t('no_programs')}>{t('no_programs_text')}</Empty></Section>;
  const rows = (all: Found[]): ReactNode => <FoundList>{all.map((x) => <FoundRow key={x.base.code} f={x} plain={blank} inside />)}</FoundList>;
  if (blank) return (
    <Section title={t('programs')}>
      <div className="stack g20">
        {!staff && (
          <div className="panel pg-invite">
            <p className="h3">{t('blank_title_uni')}</p>
            <p className="muted">{t('blank_text')}</p>
            <div><Btn to={askAll(`/u/${u.slug}`)}>{t('blank_btn')}</Btn></div>
          </div>
        )}
        {rows(list)}
      </div>
    </Section>
  );
  return (
    <div className="stack g32">
      <h2 className="sr">{t('programs')}</h2>
      {GROUPS.map((g) => {
        const here = list.filter((x) => x.group === g);
        return here.length > 0 && <section key={g}><h3 className="h2">{say.t(g)}</h3>{rows(here)}</section>;
      })}
      <Estimate />
    </div>
  );
}
