// What students and guests say is wrong here, beside the facts it is about, and our answer to it.
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { FactTable } from '../../../../shared/facts';
import type { Text3 } from '../../../../shared/names';
import type { DataReport, ReportPart } from '../../../../shared/types';
import { api, ApiError, unsure } from '../../../api';
import { useT } from '../../../context';
import { useAction, useKept } from '../../../data';
import { program as reported } from '../../../i18n/program';
import { Link } from '../../../router';
import { toast } from '../../../ui/float';
import { Btn, Choice, Empty, ErrorLine, stopAtWrong, TextArea } from '../../../ui/kit';
import { AddFact, byPage, FactCard, isOpen, keyOf, OpenedLine, OpenPage, sameRows, useDesk } from '../facts';
import { settle } from './publish';
import { deskOf } from './way';

/** Where the thing stands that somebody says is wrong. */
const ABOUT: Record<ReportPart, FactTable[]> = {
  language: ['language_routes'], price: ['tuition_fees', 'scholarships'], dates: ['intakes'], papers: ['required_documents'], requirements: ['admission_requirements'], link: ['programs'], other: [],
};

export function Reports() {
  const { institution, words: { t } } = useDesk();
  const { reports } = institution!;
  const answered = <Link className="link" to="/staff/data/reports?show=done">{t('i_answered')}</Link>;
  if (!reports.length) return <Empty icon="megaphone" title={t('i_no_reports')} action={answered}>{t('i_no_reports_text')}</Empty>;
  return (
    <>
      {reports.map((r) => <OneReport key={r.id} report={r} />)}
      <p>{answered}</p>
    </>
  );
}

/** Also on the page with the reports of all institutions, each inside the desk of its own. */
export function OneReport({ report }: { report: DataReport }) {
  const desk = useDesk();
  const { institution, facts, programs, words: { t, f } } = desk;
  const part = useT(reported);
  const program = programs.find((p) => p.row.code === report.program);
  const tables = ABOUT[report.part];
  const rows = program ? sameRows(byPage(desk, facts.filter((x) => desk.program(x) === program && tables.includes(x.table))).flatMap((g) => g.facts)).sort(([a], [b]) => Number(isOpen(b)) - Number(isOpen(a))) : [];
  /** Only they can tell who is right. */
  const pages = [...new Set(rows.flatMap(([x]) => desk.source(x) ?? []))];
  const id = `di-report-${report.id}`;
  return (
    <article className="panel di-report" aria-labelledby={id}>
      <header>
        <h2 className="h3" id={id}>{part(`r_${report.part}`)}: {program ? f.text(program.row.name as Text3) : t(report.program ? 'i_program_gone' : 'whole_place')}</h2>
        <p className="small muted">{report.student ?? t('i_guest')}, {f.ago(report.created_at)}</p>
      </header>
      <blockquote>{report.text}</blockquote>
      {program ? (
        <div className="di-report-facts">
          <div className="split">
            <h3 className="h3">{t('i_report_facts')}</h3>
            <Link className="link" to={deskOf(institution!.place.id, { view: 'programs', program: String(program.id) })}>{t('i_all_of_program')}</Link>
          </div>
          {pages.length > 0 && <ul className="di-open">{pages.map((s) => <li key={s.id}><div><b>{s.title}</b><OpenedLine source={s} /></div><OpenPage source={s} label={s.title} /></li>)}</ul>}
          {rows.length ? rows.map((set) => <FactCard key={keyOf(set[0])} facts={set} />) : tables.length > 0 && <p className="muted">{t('i_none')}</p>}
          {!rows.length && tables.length > 0 && <div><AddFact tables={tables} parent={program.id} /></div>}
        </div>
      ) : null}
      <Answer report={report} />
    </article>
  );
}

/** Closes a report: corrected, or right as it stands. Whoever has an account gets the answer; a guest cannot. */
function Answer({ report }: { report: DataReport }) {
  const { renew, words: { t } } = useDesk();
  const [state, setState] = useKept<'fixed' | 'right' | ''>(`report ${report.id} state`, '');
  const [text, setText] = useKept(`report ${report.id}`, '');
  const [tried, setTried] = useState(false);
  const { busy, error, run } = useAction();
  const body = useRef<HTMLFormElement>(null);
  const send = () =>
    run(async (since) => {
      flushSync(() => setTried(true));
      if (stopAtWrong(body.current!) || !state || !text.trim()) return;
      let late = false;
      try {
        await api('POST', `/data/reports/${report.id}`, { state, answer: text.trim(), tried: since });
      } catch (e) {
        late = e instanceof ApiError && e.code === 'changed';
        // Perhaps only the word that it has arrived was lost: then the report waits no longer, and goes from this page.
        const gone = unsure(e) && (await renew().then((x) => 'place' in x && !x.reports.some((r) => r.id === report.id), () => false));
        if (!late && !gone) throw e;
      }
      if (late) toast(t('i_answer_late'), { tone: 'warn' });
      else toast(t(report.student ? 'i_answer_sent' : 'i_answer_kept'), { tone: 'ok' });
      setText('');
      setState('');
      await settle();
    });
  return (
    <form
      className="stack g16" ref={body} noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <Choice
        label={t('i_outcome')} value={state} onChange={setState} error={tried && !state && t('x_choose')}
        options={[{ value: 'fixed', label: t('i_fixed') }, { value: 'right', label: t('i_right') }]}
      />
      <TextArea
        label={t(report.student ? 'i_answer' : 'i_note')} hint={report.student ? t('i_answer_student', { name: report.student }) : t('i_note_guest')} rows={3} maxLength={1000} value={text} onChange={setText}
        error={tried && !text.trim() && t(report.student ? 'i_answer_empty' : 'i_note_empty')}
      />
      <ErrorLine error={error} />
      <div><Btn type="submit" size="s" busy={busy}>{t(report.student ? 'i_answer_send' : 'i_answer_keep')}</Btn></div>
    </form>
  );
}
