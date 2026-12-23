// What it asks for, point by point; and apart from it what the country asks for before it lets anybody in.
import type { CountryInfo, Program, Requirement, VisaRule } from '../../shared/catalog';
import type { Found } from '../../shared/find';
import type { Country } from '../../shared/names';
import type { Profile } from '../../shared/profile';
import { inUsd, type Rates } from '../../shared/rounds';
import { useFmt, useT } from '../context';
import { program as words } from '../i18n/program';
import { Link } from '../router';
import { askFor, useSay } from '../say';
import { Checks, Origin } from '../ui/checks';
import { Icon, Section } from '../ui/kit';

/** They decide nothing by themselves, so the rules do not weigh them: they are told. */
const TOLD = ['interview', 'contest', 'women'] as const;
type Told = Extract<Requirement, { kind: (typeof TOLD)[number] }>;

export function Needs({ x, profile, blank, staff }: { x: Found; profile: Profile; blank: boolean; staff: boolean }) {
  const t = useT(words);
  const say = useSay();
  const { f } = say;
  const u = x.university;
  const told = x.program.needs.filter((n): n is Told => (TOLD as readonly string[]).includes(n.kind));
  const name = (n: Told) => (!n.value ? t(n.kind) : n.kind === 'women' ? t('women_yes') : t(`${n.kind}_${n.soft ? 'maybe' : 'yes'}`));
  // Whose terms are these? Nobody's yet, as long as nobody has said where they are from.
  const others = profile.extra.citizenship ? [] : (Object.keys(x.base.only ?? {}) as Country[]);
  return (
    <Section id="requirements" title={say.t('list')}>
      <div className="stack g20">
        <Checks j={x} u={u} unsure={profile.extra.unsure} blank={blank} staff={staff} />
        {told.length > 0 && (
          <ul className="checks">
            {told.map((n) => (
              <li key={n.kind} className="plain">
                <span className="check-dot" />
                <span className="check-body"><b>{name(n)}</b>{n.note && <span className="check-note">{f.text(n.note)}</span>}<Origin proof={n.proof} sources={u.sources} term={n.term} /></span>
              </li>
            ))}
          </ul>
        )}
        {others.length > 0 && (
          <p className="pg-hint">
            {t('terms_differ', { list: others.map((c) => f.country(c)).join(', ') })}
            {!staff && <>{' '}<Link className="link" to={askFor('citizenship')}>{say.t('q_citizenship')}</Link></>}
          </p>
        )}
      </div>
    </Section>
  );
}

/** The rules for these studies and this citizenship; those written for a citizenship stand in for the general ones of their kind. */
export function visaRules(rules: VisaRule[], level: Program['level'], citizenship: Country): VisaRule[] {
  const here = rules.filter((r) => !r.levels.length || r.levels.includes(level));
  // Without a citizenship there is nobody to choose for: all of them, each saying whom it is for.
  if (!citizenship) return here;
  const own = here.filter((r) => r.citizenship === citizenship);
  return [...here.filter((r) => !r.citizenship && !own.some((o) => o.kind === r.kind)), ...own];
}

export function Visa({ p, country, citizenship, rates }: { p: Program; country: CountryInfo; citizenship: Country; rates: Rates }) {
  const t = useT(words);
  const f = useFmt();
  const rules = visaRules(country.visa, p.level, citizenship);
  const free = p.routes.some((r) => r.kind === 'none') && rules.some((r) => r.kind === 'language');
  const usd = (r: VisaRule) => (r.amount && r.currency && r.currency !== 'USD' ? inUsd(r.amount, r.currency, rates) : null);
  return (
    <section id="visa" className="panel pg-visa">
      <h2 className="h2"><Icon name="airplane-tilt" size={26} />{t('visa')}</h2>
      <p>{t('visa_text', { country: f.country(country.code) })}</p>
      {free && <p><b>{t('visa_language')}</b></p>}
      {rules.length > 0 ? (
        <ul className="checks">
          {rules.map((r, i) => {
            const about = usd(r);
            return (
              <li key={i} className="plain">
                <span className="check-dot" />
                <span className="check-body">
                  <b>{t(`v_${r.kind}`)}{r.amount && r.currency ? `: ${f.money(r.amount, r.currency)}` : ''}</b>
                  {about && <span className="check-have">{f.usd(about)}</span>}
                  {r.note && <span className="check-note">{f.text(r.note)}</span>}
                  {r.citizenship && <span className="check-have">{t('v_for', { country: f.country(r.citizenship) })}</span>}
                  <Origin proof={r.proof} sources={country.sources} term={r.term} named />
                </span>
              </li>
            );
          })}
        </ul>
      ) : <p className="pg-hint">{t('visa_none')}</p>}
    </section>
  );
}
