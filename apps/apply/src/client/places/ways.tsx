// What to apply for: the programme, the start, the subject. All of it stands in the address.
import type { Program } from '../../shared/catalog';
import type { Evaluation } from '../../shared/match';
import type { Option } from '../../shared/suggest';
import { useFmt, useT } from '../context';
import { places } from '../i18n/places';
import { setQuery } from '../router';
import { Choice, Fold, Icon, Input, Section, Signal } from '../ui/kit';
import { Terms } from './row';
import { line, type Words } from './words';

/** The level and the language, where the name does not say them: «Magistratura», «ingliz tilida». */
function useMore() {
  const f = useFmt();
  const t = useT(places);
  return (p: Program) => {
    const name = f.text(p.name).toLowerCase();
    const said = (word: string) => name.includes(word.toLowerCase().slice(0, 6));
    const langs = p.teach.map((l) => f.teach(l)).filter((l) => !said(l));
    return line([!said(f.level(p.level)) && f.level(p.level), langs.length > 0 && t('teach_in', { x: langs.join(', ') })]);
  };
}

export function Ways({ options, value, words, plain }: { options: Option[]; value: string; words: Words; /** without verdicts */ plain: boolean }) {
  const t = useT(places);
  const f = useFmt();
  const more = useMore();
  const many = options.length > 1;
  const lines = options.map(({ program: p, ev }) => {
    const inside = (
      <>
        <span className="pl-way-name"><b>{f.text(p.name)}</b>{more(p) && <span className="small muted">{more(p)}</span>}</span>
        {!plain && many && <Signal verdict={ev.verdict}>{words.why(ev)}</Signal>}
        <span className="pl-facts"><Terms program={p} ev={ev} words={words} /></span>
      </>
    );
    return many ? (
      <label key={p.code} className="pl-way-row">
        <input type="radio" name="way" checked={p.code === value} onChange={() => setQuery({ p: p.code, t: null, m: null })} />
        {inside}
      </label>
    ) : <div key={p.code} className="pl-way-row one">{inside}</div>;
  });
  return (
    <div className="pl-list">
      {many ? <fieldset className="pl-ways"><legend className="h2">{t('ways')}</legend>{lines}</fieldset> : <Section title={t('way')}>{lines}</Section>}
    </div>
  );
}

/** When to begin and what to study, where there is something to choose. */
export function Wishes({ program, starts, ev, major, words }: { program: Program; starts: Evaluation[]; ev: Evaluation; major: string; words: Words }) {
  const t = useT(places);
  const f = useFmt();
  const majors = program.majors ?? [];
  // Few lists of ours are complete: a subject may be typed, unless the programme is that one subject.
  const free = program.level !== 'language' && !(majors.length === 1 && (program.name.en ?? '').includes(majors[0]));
  if (starts.length < 2 && !free) return null;
  return (
    <div className="stack g24">
      {starts.length > 1 && (
        <Choice
          label={t('start')} value={ev.intake?.term ?? ''} onChange={(term) => setQuery({ t: term })}
          options={starts.map((s) => ({ value: s.intake!.term, label: <span className="pl-start">{f.term(s.intake!.term)} <small>{words.door(s).text}</small></span> }))}
        />
      )}
      {free && (
        <div className="pl-major">
          <Input label={t('major')} optional value={major} onChange={(m) => setQuery({ m })} hint={majors[0] && t('major_hint', { x: majors[0] })} maxLength={120} list={majors.length ? 'pl-majors' : undefined} autoComplete="off" />
          {majors.length > 0 && <datalist id="pl-majors">{majors.map((m) => <option key={m} value={m} />)}</datalist>}
          {majors.length > 1 && <Fold title={t('majors', { n: majors.length })}><ul className="pl-majors" lang="en">{majors.map((m) => <li key={m}><button type="button" aria-pressed={m === major} onClick={() => setQuery({ m: m === major ? null : m })}>{m}{m === major && <Icon name="check" size={18} />}</button></li>)}</ul></Fold>}
        </div>
      )}
    </div>
  );
}
