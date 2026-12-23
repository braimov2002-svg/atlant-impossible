// What is to be done with this case now: one thing, by when, and the button for it.
import type { ReactNode, RefObject } from 'react';
import { blockers } from '../../../shared/checklist';
import { daysBetween, tashkentToday } from '../../../shared/dates';
import { cannotWait } from '../../../shared/next';
import { senderOf } from '../../../shared/status';
import type { AppDetail, StudentDetail } from '../../../shared/types';
import { Lines } from '../../applications/typing';
import { isOver, msOf, wasSent } from '../../applications/when';
import { papersOf } from '../../applications/zip';
import { useFmt, useT } from '../../context';
import { desk } from '../../i18n/desk';
import { useSay as useJudge } from '../../say';
import { Link } from '../../router';
import { lastWord, useWho } from '../../ui/history';
import { Banner, Btn, Icon, Section, type BtnProps } from '../../ui/kit';
import type { Open } from './case';
import type { Step } from './choose';
import { useChanged } from './details';
import { isUrl } from './form';
import { Site } from './letters';
import { isListed, useCheckLink, useItemName } from './papers';
import { factsOf, type Stand } from './stand';
import { isOurs, isTheirs, mustPost } from './words';

interface Say {
  title: string;
  text?: ReactNode;
  /** Somebody of us has to act: the panel stands out only then. */
  act?: boolean;
  btns?: ReactNode;
}
interface Props { a: AppDetail; who: StudentDetail | undefined; open: (o: Open) => void }

export function NextPart({ a, who, open, head }: Props & { head: RefObject<HTMLHeadingElement | null> }) {
  const t = useT(desk);
  const say = useSay({ a, who, open });
  const theirs = isTheirs(a);
  const letter = isOurs(a) && !theirs && a.letters.find((l) => !l.handled);
  return (
    <section className="dk-now">
      <div className={`panel dk-next ${say.act ? 'brand' : ''}`}>
        <h2 className="h2" ref={head} tabIndex={-1}>{say.title}</h2>
        {say.text && <div className="stack g8">{say.text}</div>}
        {say.btns && <div className="cluster">{say.btns}</div>}
      </div>
      {letter && <Banner icon="envelope-simple" title={t('n_letter')} action={<Btn kind="line" size="s" onClick={() => open({ do: 'letter', id: letter.id })}>{t('n_letter_btn')}</Btn>}>{letter.subject}<br />{letter.from}</Banner>}
      {a.status !== 'draft' && (
        <div className="dk-deeds">
          {['submitted', 'preparing', 'fix'].includes(a.status) && !(theirs && wasSent(a)) && <Btn kind="quiet" size="s" onClick={() => open({ do: 'step', to: 'fix' })}>{t(a.status === 'fix' ? 'ask_again' : 'ask_fix')}</Btn>}
          <Btn kind="quiet" size="s" onClick={() => open({ do: 'other' })}>{t(theirs ? 'own_correct' : 'other')}</Btn>
        </div>
      )}
    </section>
  );
}

function useSay({ a, who, open }: Props): Say {
  const t = useT(desk);
  const f = useFmt();
  const link = useCheckLink();
  const name = useItemName(who?.documents);
  const today = tashkentToday();

  const btn = (text: string, onClick: () => void, kind: BtnProps['kind'] = 'main', icon?: BtnProps['icon']) => <Btn kind={kind} icon={icon} onClick={onClick}>{text}</Btn>;
  const step = (to: Step, text: string, kind?: BtnProps['kind']) => btn(text, () => open({ do: 'step', to }), kind);
  const answer = (kind?: BtnProps['kind']) => btn(t('answered'), () => open({ do: 'answer' }), kind);
  const write = (kind?: BtnProps['kind']) => btn(t('write_student'), () => open({ do: 'talk' }), kind);
  /** «24-dekabrgacha tugating, 2 kun qoldi» */
  const by = (day: string | null | undefined, key: 'due' | 'stu' | 'rep' | 'mail') => {
    if (!day) return t(key === 'rep' || key === 'mail' ? `${key}_none` : 'due_none');
    const left = daysBetween(today, day);
    return t(left < 0 ? `${key}_late` : left ? `${key}_by` : `${key}_today`, { day: f.day(day), n: Math.abs(left) });
  };
  const whose = useWho(a.student!.id);
  const last = lastWord(a);
  const when = last && [whose(last), f.moment(last.at)].join(', ');
  const quote = last?.note && <p className="dk-quote">{last.doc && <b>{f.doc(last.doc)}: </b>}{last.note}</p>;
  const said = last && <><p>{when}</p>{quote}</>;

  const own = senderOf(a.university.submit) === 'student';
  if (isTheirs(a) && a.turn !== 'nobody') {
    if (a.status === 'preparing') {
      const shut = !wasSent(a) && !!a.close_on && a.close_sure && a.close_on < today;
      return {
        title: shut ? t('n_shut', { day: f.day(a.close_on) }) : t('n_own'), btns: write(shut ? 'main' : 'line'),
        text: <>{when && <p>{t('n_own_back', { who: when })}</p>}{quote}{!wasSent(a) && <p>{t('n_own_yet')}</p>}<p>{t(shut ? 'n_shut_text' : 'n_own_help')}</p></>,
      };
    }
    const at = a.status === 'interview' ? a.interview_at : null;
    const day = at ? (isOver(a) ? t('n_talk_over_text', { when: f.moment(at) }) : `${t('interview_on', { when: f.moment(at) })}. ${t('n_talk_time', { left: f.until(tashkentToday(new Date(msOf(at)))) })}`)
      : a.status === 'accepted' ? a.offer_until && by(a.offer_until, 'rep')
      : a.turn === 'university' && a.expected_on && t(a.expected_on < today ? 'n_ask_text' : 'n_wait_by', { day: f.day(a.expected_on), left: f.until(a.expected_on) });
    return {
      title: a.status === 'fix' ? t('n_own_fix') : f.status(a.status), btns: write('line'),
      text: <>{said}{day && <p>{day}</p>}<p>{(a.turn === 'university' || a.status === 'interview') && `${t('n_own_on')} `}{t('n_own_help')}</p></>,
    };
  }

  // Read in a minute, and it may change everything; only our own work with its day goes first.
  const letter = !isOurs(a) && a.letters.find((l) => !l.handled);
  if (letter) {
    return {
      act: true, title: t('n_letter'), text: <><p><b>{letter.subject}</b><br />{letter.from}, {f.moment(letter.created_at)}</p>{letter.suggested && <p>{t('seems', { status: f.status(letter.suggested) })}</p>}</>,
      btns: btn(t('n_letter_btn'), () => open({ do: 'letter', id: letter.id }), 'main', 'envelope-open'),
    };
  }

  // The university has closed while we were still checking: whether the student was there in time only they can say.
  if (cannotWait(a, today) && a.close_on! < today) return { act: true, title: t('n_shut', { day: f.day(a.close_on) }), text: <p>{t('n_shut_text')}</p>, btns: write() };

  switch (a.status) {
    case 'draft': {
      const lacks = blockers(a.items);
      return {
        title: t('n_draft'), btns: write(),
        // The last day of a start that is not theirs says nothing.
        text: a.shut ? <p>{t(`n_draft_${a.shut}`)}</p> : a.blocks.includes('too_early') ? <p>{t('n_draft_early', { term: f.term(a.term) })}</p> : (
          <>
            {/* That nobody knows the day stands above already. */}
            {a.send_by && <p>{by(a.send_by, 'stu')}</p>}
            {lacks.length > 0 && <p>{t('n_draft_papers', { list: lacks.map(name).join(', ') })}</p>}
            {a.missing.length > 0 && <p>{t('n_draft_fields', { n: a.missing.length })}</p>}
            {!lacks.length && !a.missing.length && <p>{t('n_draft_ready')}</p>}
          </>
        ),
      };
    }
    case 'submitted': {
      const papers = papersOf(a.items);
      const left = papers.filter((i) => i.state === 'uploaded').length;
      if (left) {
        const begun = left < papers.length;
        return { act: true, title: t(begun ? 'n_check_on' : 'n_check', { n: left }), text: <p>{by(a.due?.on, 'due')}</p>, btns: <Btn icon="list-magnifying-glass" to={link('')}>{t(begun ? 'check_on' : 'check_start')}</Btn> };
      }
      const lacks = blockers(a.items);
      if (lacks.length) return { act: true, title: t('n_lacks', { n: lacks.length }), text: <><p>{lacks.map(name).join(', ')}</p><p>{by(a.due?.on, 'due')}</p></>, btns: step('fix', t('n_lacks_btn')) };
      // For a partner that comes while it is being submitted; here this is our last step.
      const forms = own ? formsOf(a) : [];
      const text = <><p>{t(own ? 'n_right_own' : 'n_right_text')}</p>{forms.length > 0 && <p>{t('b_forms', { list: forms.map(name).join(', ') })}</p>}<p>{by(a.due?.on, 'due')}</p></>;
      return { act: true, title: t('n_right'), text, btns: step('preparing', t(own ? 'n_right_own_btn' : 'n_right_btn')) };
    }
    case 'preparing': {
      const { method, intakes } = a.full_program;
      const rounds = intakes.filter((i) => i.term === a.term);
      const opens = (rounds.find((i) => i.close === a.close_on) ?? rounds[0])?.open;
      const early = !wasSent(a) && !!opens && opens > today;
      return {
        act: !early, title: early ? t('n_early', { day: f.day(opens) }) : t('n_send'),
        text: <>{early && <p>{t('n_early_text')}</p>}<p>{t(method === 'email' || method === 'post' ? `how_${method}` : 'how_partner')}</p><p>{by(a.due?.on, 'due')}</p></>,
        btns: <>{step('sent', t('n_send_btn'), early ? 'line' : 'main')}{a.website && <Btn kind="line" icon="arrow-up-right" href={a.website}>{t('open_site')}</Btn>}</>,
      };
    }
    case 'fix': return { title: t('n_fix'), text: <>{said}<p>{wasSent(a) ? t('n_fix_uni') : by(a.send_by, 'stu')}</p></>, btns: <>{write()}{step(wasSent(a) ? 'preparing' : 'submitted', t(wasSent(a) ? 't_preparing' : 't_submitted'), 'line')}</> };
    case 'sent':
    case 'mailed':
    case 'review':
    case 'waitlist': {
      if (mustPost(a)) {
        const { docs_by: until, postmark } = a.full_program.intakes.find((i) => i.term === a.term) ?? {};
        return {
          act: true, title: t('n_post'), btns: <>{step('mailed', t('n_post_btn'))}{answer('line')}</>,
          text: <><p>{a.items.filter((i) => i.original).map(name).join(', ')}</p><p>{postmark && until ? t('mail_marked', { day: f.day(until) }) : by(until, 'mail')}</p></>,
        };
      }
      const late = !!a.expected_on && a.expected_on < today;
      return {
        act: late, title: t(late ? 'n_ask' : a.status === 'waitlist' ? 'n_waitlist' : 'n_wait'), text: <p>{a.expected_on ? t(late ? 'n_ask_text' : 'n_wait_by', { day: f.day(a.expected_on), left: f.until(a.expected_on) }) : t('n_wait_none')}</p>,
        btns: <>{answer()}<Btn kind="line" icon="arrow-up-right" href={a.website}>{t('open_site')}</Btn></>,
      };
    }
    case 'interview': {
      const edit = (text: string, kind?: BtnProps['kind']) => btn(text, () => open({ do: 'work' }), kind);
      if (!a.interview_at) return { act: true, title: t('interview_none'), text: <p>{t('n_talk_none_text')}</p>, btns: <>{edit(t('n_talk_set'))}{answer('line')}</> };
      if (isOver(a)) return { act: true, title: t('n_talk_over'), text: <p>{t('n_talk_over_text', { when: f.moment(a.interview_at) })}</p>, btns: answer() };
      const place = a.interview_place;
      return {
        act: !place, title: t('interview_on', { when: f.moment(a.interview_at) }), btns: <>{place ? write() : edit(t('n_talk_place'))}{answer('line')}{place && edit(t('n_talk_move'), 'line')}</>,
        text: <p>{t('n_talk_time', { left: f.until(tashkentToday(new Date(msOf(a.interview_at)))) })} {!place ? t('n_talk_no_place') : isUrl(place) ? <Site url={place} /> : place}</p>,
      };
    }
    case 'accepted': {
      const late = !!a.offer_until && a.offer_until < today;
      return { act: late, title: t(late ? 'n_offer_late' : 'n_offer'), text: <p>{by(a.offer_until, 'rep')}</p>, btns: <>{write()}{step('enrolled', t('n_offer_yes'), 'line')}{step('declined', t('n_offer_no'), 'line')}</> };
    }
    default: return { title: f.status(a.status), text: said };
  }
}

/** What we fill in for the student and nobody has uploaded yet. */
const formsOf = (a: AppDetail) => a.items.filter((i) => i.state === 'staff' && i.required && !i.later && !i.direct);

/** A paper may no longer agree with it, or the university may have the old one. */
export function ChangedPart({ a, who }: { a: AppDetail; who: StudentDetail }) {
  const t = useT(desk);
  const list = useChanged()(a, who);
  if (!list.length) return null;
  return (
    <section>
      <h3 className="h3 dk-mind"><Icon name="warning/fill" size={20} />{t('changed')}</h3>
      <p className="dk-hint">{t(isOurs(a) ? 'changed_ours' : 'changed_uni')}</p>
      <Lines list={list} />
    </section>
  );
}

/** Before it goes to the university: what is easily forgotten and costs a year. */
export function BeforePart({ a, who, stand, open }: Props & { /** null: students cannot see the programme; undefined: not known yet. */ stand: Stand | null | undefined }) {
  const t = useT(desk);
  const link = useCheckLink();
  const name = useItemName(who?.documents);
  const judge = useJudge();
  const unseen = papersOf(a.items).filter((i) => i.state === 'uploaded');
  const lacks = blockers(a.items);
  const forms = formsOf(a);
  const direct = a.items.filter((i) => i.state === 'staff' && i.required && !i.later && i.direct);
  const down = (id: string, text: string) => <a className="link" href={`#${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView(); }}>{text}</a>;
  const papers = down('dk-papers', t('b_papers'));
  const list: [text: string, act: ReactNode][] = [];
  if (!isListed(a)) list.push([t('unlisted'), a.website && <a key="b" className="link" href={a.website} target="_blank" rel="noreferrer">{t('open_site')}</a>]);
  if (stand === null) list.push([t('b_gone'), <Link key="b" className="link" to={factsOf(a)}>{t('stand_open')}</Link>]);
  else if (stand?.doubts.length) list.push([t('b_doubt', { n: stand.doubts.length }), <Link key="b" className="link" to={factsOf(a)}>{t('b_doubt_btn')}</Link>]);
  // Only what the student lacks: papers have a line of their own, and what nobody has confirmed stands above.
  const unmet = stand?.found.checks.filter((c) => (c.state === 'lack' || c.state === 'never') && c.key !== 'papers' && c.key !== 'window') ?? [];
  const short = stand && (stand.found.group === 'c' || stand.found.group === 'no') ? judge.lacks({ ...stand.found, checks: unmet }) : [];
  if (short.length) list.push([t('b_short', { list: short.join(', ') }), down('dk-stand', t('b_short_btn'))]);
  if (unseen.length) list.push([t('b_unseen', { n: unseen.length }), <Link key="b" className="link" to={link('')}>{t('b_check')}</Link>]);
  if (lacks.length) list.push([t('b_lacks', { list: lacks.map(name).join(', ') }), papers]);
  if (forms.length) list.push([t('b_forms', { list: forms.map(name).join(', ') }), papers]);
  if (direct.length) list.push([t('b_direct', { list: direct.map(name).join(', ') }), <button key="b" type="button" className="link" onClick={() => open({ do: 'talk' })}>{t('write_student')}</button>]);
  if (!list.length) return null;
  return (
    <Section title={t('before')}>
      <ul className="dk-before">{list.map(([text, act]) => <li key={text}><Icon name="warning/fill" size={18} /><span>{text} {act}</span></li>)}</ul>
    </Section>
  );
}
