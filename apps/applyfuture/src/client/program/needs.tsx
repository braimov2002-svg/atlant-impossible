// What it asks for, point by point; and apart from it what the country asks for before it lets anybody in.
import { useState } from 'react';
import type { CountryInfo, Program, Requirement, VisaRule } from '../../shared/catalog';
import type { Found } from '../../shared/find';
import type { Country } from '../../shared/names';
import type { Profile } from '../../shared/profile';
import { inUsd, type Rates } from '../../shared/rounds';
import { useFmt, useT } from '../context';
import { program as words } from '../i18n/program';
import { usePerson } from '../matches';
import { Link } from '../router';
import { askFor, named, useSay } from '../say';
import { Checks, Origin, shownOf } from '../ui/checks';
import { ErrorLine, Fold, Icon } from '../ui/kit';
import { Part, useNarrow } from './part';

/** They decide nothing by themselves, so the rules do not weigh them: they are told. */
const TOLD = ['interview', 'contest', 'women'] as const;
type Told = Extract<Requirement, { kind: (typeof TOLD)[number] }>;

export function Needs({ x, profile, blank, staff }: { x: Found; profile: Profile; blank: boolean; staff: boolean }) {
  const t = useT(words);
  const say = useSay();
  const { f } = say;
  const u = x.university;
  // An interview stands in the list above, one that is only possible too; here only that the page may want one and nobody knows.
  const told = x.program.needs.filter((n): n is Told => (TOLD as readonly string[]).includes(n.kind) && (n.kind !== 'interview' || (!!n.soft && !n.value)));
  const name = (n: Told) => (!n.value || n.kind === 'interview' ? t(n.kind) : n.kind === 'women' ? t('women_yes') : t(n.soft ? 'contest_maybe' : 'contest_yes'));
  // Whose terms are these? Nobody's yet, as long as nobody has said where they are from.
  const others = profile.extra.citizenship ? [] : (Object.keys(x.base.only ?? {}) as Country[]);
  // What this intake asks for is not all published: the page says so once, and every line which intake it is of.
  const before = x.checks.map((c) => c.proof?.term ?? '').sort().at(-1);
  const { tell } = usePerson();
  const [error, setError] = useState<unknown>(null);
  const onFit = (seal: string, fits: boolean | undefined) => {
    const { [seal]: _, ...rest } = profile.extra.conditions;
    void tell({ extra: { conditions: fits === undefined ? rest : { ...rest, [seal]: fits } } }).then(() => setError(null), setError);
  };
  const list = shownOf(x);
  const met = list.filter((c) => c.state === 'met').length;
  return (
    // Of an intake that is not published yet nobody can say how many are met.
    <Part id="requirements" title={say.t('list')} brief={blank || staff || before ? t('b_needs', { n: list.length }) : t('b_met', { n: list.length, met })}>
      <div className="stack g20">
        {before && x.intake && <p className="pg-hint">{t('before', { next: f.term(x.intake.term), term: f.term(before) })}</p>}
        <Checks j={x} u={u} unsure={profile.extra.unsure} blank={blank} staff={staff} onFit={staff ? undefined : onFit} />
        <ErrorLine error={error} />
        {told.length > 0 && (
          <ul className="checks">
            {told.map((n, i) => (
              <li key={i} className="plain">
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
    </Part>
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
  const narrow = useNarrow();
  const rules = visaRules(country.visa, p.level, citizenship);
  const free = p.routes.some((r) => r.kind === 'none') && rules.some((r) => r.kind === 'language');
  const usd = (r: VisaRule) => (r.amount && r.currency && r.currency !== 'USD' ? inUsd(r.amount, r.currency, rates) : null);
  const rule = (r: VisaRule, i: number) => {
    const about = usd(r);
    const [name, note] = r.kind === 'document' || r.kind === 'other' ? named(f.text(r.note)) : ['', f.text(r.note)];
    return (
      <li key={i} className="plain">
        <span className="check-dot" />
        <span className="check-body">
          <b>{name || t(`v_${r.kind}`)}{r.amount && r.currency ? `: ${f.money(r.amount, r.currency)}` : ''}</b>
          {about && <span className="check-have">{f.usd(about)}</span>}
          {note && <span className="check-note">{note}</span>}
          {r.citizenship && <span className="check-have">{t('v_for', { country: f.country(r.citizenship) })}</span>}
          <Origin proof={r.proof} sources={country.sources} term={r.term} named />
        </span>
      </li>
    );
  };
  // Many of them are opened by a press: the money and the language come first.
  const first = rules.length > 7 ? 5 : rules.length;
  const body = (
    <>
      <p>{t('visa_text', { country: f.country(country.code) })}</p>
      {free && <p><b>{t('visa_language')}</b></p>}
      {rules.length > 0 ? (
        <>
          <ul className="checks">{rules.slice(0, first).map(rule)}</ul>
          {rules.length > first && <Fold title={t('visa_more', { n: rules.length - first })}><ul className="checks">{rules.slice(first).map(rule)}</ul></Fold>}
        </>
      ) : <p className="pg-hint">{t('visa_none')}</p>}
    </>
  );
  if (narrow) return <Part id="visa" title={t('j_visa')} brief={rules.length ? t('b_visa', { n: rules.length }) : t('undetermined')}><div className="pg-visa">{body}</div></Part>;
  return <section id="visa" className="panel pg-visa"><h2 className="h2"><Icon name="airplane-tilt" size={26} />{t('visa')}</h2>{body}</section>;
}
