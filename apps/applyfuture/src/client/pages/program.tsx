// The card of one programme: can I get in, what does it take, what does it cost, until when, and where is that written.
import type { PageProps } from '../app';
import { AutoNote, proofsOf } from '../auto';
import { useApp, useFmt, useT } from '../context';
import type { Found } from '../../shared/find';
import { todayIn } from '../../shared/dates';
import { program as words } from '../i18n/program';
import { Star, useSaved } from '../places/saved';
import { Answer, Dock, useStart } from '../program/answer';
import { Costs } from '../program/costs';
import { Dates, roundsOf } from '../program/dates';
import { About, Identity, Outline, Sources } from '../program/facts';
import { How } from '../program/how';
import { Jump } from '../program/jump';
import { Needs, Visa, visaRules } from '../program/needs';
import { Papers } from '../program/papers';
import { useNarrow } from '../program/part';
import { useMine, usePlace, type Here, type Mine } from '../program/place';
import { Report } from '../program/report';
import { Btn, Empty, Page, Show } from '../ui/kit';
import '../css/program.css';

/** Another programme is another page, although the address looks alike. */
export default function ProgramPage({ params: { slug, code } }: PageProps) {
  return <Card key={`${slug}/${code}`} slug={slug} code={code} />;
}

function Card({ slug, code }: { slug: string; code: string }) {
  const t = useT(words);
  const f = useFmt();
  const saved = useSaved();
  const here = usePlace(slug, code);
  const mine = useMine();
  const x = here.list?.find((y) => y.base.code === code);
  const { u } = here;
  return (
    <Page title={x ? f.text(x.program.name) : t('programme')} tab={x && `${f.text(x.program.name)}, ${x.university.name}`} back={u ? `/u/${slug}` : '/study'} actions={u && saved && <Star id={u.id} name={u.name} saved={saved} />}>
      {!here.gone || x ? (
        <Show q={{ data: mine.wait ? undefined : x, error: here.error, loading: !here.error, reload: here.reload }} wait={<Outline panel />}>{(y) => <One x={y} here={here} mine={mine} />}</Show>
      ) : u ? (
        <Empty icon="graduation-cap" title={t('code_gone')} action={<Btn to={`/u/${slug}`}>{t('see_programs', { name: u.name })}</Btn>}>{t('code_gone_text')}</Empty>
      ) : (
        <Empty icon="buildings" title={t('gone')} action={<Btn to="/study">{t('see_all')}</Btn>}>{t('gone_text')}</Empty>
      )}
    </Page>
  );
}

function One({ x, here: { catalog, place, profile, told }, mine }: { x: Found; here: Here; mine: Mine }) {
  const { user } = useApp();
  const t = useT(words);
  const start = useStart(x, catalog!);
  const narrow = useNarrow();
  const { university: u, program: p } = x;
  const country = catalog!.countries.find((c) => c.code === u.country)!;
  const today = todayIn(country.zone);
  const staff = !!user && user.role !== 'student';
  const blank = !told;
  const [apps, refused] = [mine.apps, mine.refused].map((l) => l.filter((a) => a.university.id === u.id && a.program.code === x.base.code));
  const answer = { x, place, blank, staff, apps, refused, start };
  const proofs = [...proofsOf({ ...p, intakes: roundsOf(p.intakes, today) }), ...u.accreditations.map((a) => a.proof)];
  return (
    <div className="pg">
      <Identity u={u} link />
      <AutoNote proofs={[...proofs, ...visaRules(country.visa, p.level, profile.extra.citizenship).map((r) => r.proof)]} />
      <div className="pg-frame">
        <Answer {...answer} />
        <div className={narrow ? 'pg-main folded' : 'pg-main'}>
          {!narrow && (
            <Jump parts={[
              { id: 'requirements', label: t('j_needs') }, { id: 'papers', label: t('j_papers') }, { id: 'costs', label: t('costs') }, { id: 'dates', label: t('j_dates') },
              { id: 'how', label: t('j_how') }, { id: 'visa', label: t('j_visa') }, { id: 'sources', label: t('sources') },
            ]} />
          )}
          <About u={u} p={p} today={today} />
          <Needs x={x} profile={profile} blank={blank} staff={staff} />
          <Papers x={x} profile={profile} docs={mine.docs} today={today} />
          <Costs x={x} rates={catalog!.rates} on={catalog!.rates_on} />
          <Dates x={x} today={today} />
          <How u={u} p={p} />
          <Visa p={p} country={country} citizenship={profile.extra.citizenship} rates={catalog!.rates} />
          <Sources u={u} proofs={proofs} today={today}>
            {!staff && <Report university={u.slug} program={x.base.code} />}
          </Sources>
        </div>
      </div>
      <Dock {...answer} />
    </div>
  );
}
