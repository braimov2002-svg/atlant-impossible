// What is still needed: every open application is a station with the papers nobody before it asks for.
import type { Item } from '../../shared/checklist';
import { daysBetween } from '../../shared/dates';
import { senderOf, type Sender } from '../../shared/status';
import type { AppRow, Needed } from '../../shared/types';
import { useFmt, useT } from '../context';
import { choose } from '../i18n/choose';
import { own } from '../i18n/own';
import { papers } from '../i18n/papers';
import { Link, useRoute } from '../router';
import { small } from '../say';
import { DOC_ICON, DocState, OthersSend, useDocName, useExams } from '../ui/docs';
import { Btn, Fold, Icon, Row, Rows, Section } from '../ui/kit';
import { Tile } from '../ui/tile';
import { isBroken, isMust, isRush, isTight, isUnsent, isWanted, keyOf, lineOf, soonest, split, type Plan, type Stop } from './plan';

interface Acts {
  apps: AppRow[];
  today: string;
  /** The one whose button stands out. */
  next: Needed | undefined;
  /** Those that lie on this device and wait for a word (choose/bring.tsx). */
  waits?: ReadonlySet<string>;
  onUpload: (i: Needed) => void;
}

/** The address that opens a paper on top of what the page shows now. */
export function useDocLink() {
  const { query } = useRoute();
  const tab = query.get('tab');
  return (id: number) => `/docs?${tab ? `tab=${tab}&` : ''}doc=${id}`;
}
/** «Another document» is called what the university calls it. */
export function useNeedName() {
  const f = useFmt();
  const name = useDocName();
  return (i: Item | Needed, part?: boolean) => name({ ...i, title: i.type === 'other' && i.note ? split(f.text(i.note))[0] : undefined }, part);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Somebody may apply to one university twice: it is named once. */
const unisOf = (list: Needed['for']) => [...new Map(list.map((x) => [x.from.university.id, x.from.university])).values()];

/** Our own last day for an application: «8-yanvargacha», «taxminan …» while the university has not announced its day, «imkon qadar tez» once it has been sent. */
export function useDue(apps: AppRow[], today: string) {
  const t = useT(papers);
  const o = useT(own);
  const f = useFmt();
  /** `send`: as a sentence that asks for it. */
  return ({ id, send_by: on }: { id: number; send_by: string | null }, send?: boolean) => {
    const a = apps.find((x) => x.id === id);
    if (a && isRush(a)) return t(!send ? 'soon' : isUnsent(a) ? 'send_again' : 'send_done');
    if (a && isTight(a, today)) return send ? t('send_tight') : small(o(a.close_sure ? 'd_close' : 'd_close_about', { day: f.day(a.close_on) }));
    const key = on ? (`${on < today ? 'was' : 'by'}_${a?.close_sure ? 'day' : 'about'}` as const) : 'no_day';
    return t(`${send ? 'send_' : ''}${key}`, { day: f.day(on) });
  };
}

/** `bare`: a tab above it bears its name already. */
export function NeededList({ plan, bare, ...acts }: { plan: Plan; bare?: boolean } & Acts) {
  const t = useT(papers);
  const { fix, loose, stops, later, extra, staff, direct } = plan;
  const canWait = later.some((i) => i.for.some(({ from }) => acts.apps.some((a) => a.id === from.id && isUnsent(a))));
  return (
    <>
      {lineOf(plan).length > 0 ? (
        <Section title={!bare && t(plan.basic ? 'basics_list' : 'needed')}>
          {stops.some((s) => s.items.some((i) => isWanted(i) && unisOf(i.for).length > 1)) && <p className="muted pa-once">{t('once')}</p>}
          {plan.basic ? (
            <>
              {fix.length > 0 && <div className="pa-fix"><h3 className="h3">{t('fix')}</h3><Lines items={fix} {...acts} /></div>}
              <Lines items={loose} {...acts} />
              <div className="pa-after"><Btn kind="soft" icon="buildings" to="/study">{t('choose_uni')}</Btn></div>
            </>
          ) : <Stops fix={fix} stops={stops} {...acts} />}
        </Section>
      ) : stops.length > 1 && <Section title={t('ready_apps')}><Apps stops={stops} all={stops} {...acts} /></Section>}
      {later.length > 0 && <Section title={t('later')}>{canWait && <p className="muted">{t('later_text')}</p>}<Lines items={later} {...acts} /></Section>}
      <OthersSend items={direct.map((i) => ({ key: keyOf(i), type: i.type, uni: unisOf(i.for).map((u) => u.name).join(', '), note: i.for[0].note }))} />
      {(extra.length > 0 || staff.length > 0) && (
        <div>
          {extra.length > 0 && <Fold title={t('extra', { n: extra.filter((i, n) => !isPart(i, n, extra)).length })}><p className="muted">{t('extra_text')}</p><Lines items={extra} {...acts} /></Fold>}
          <Blanks items={staff} />
        </div>
      )}
    </>
  );
}

/** Who fills in the universities' own forms. Where both do, each says for whom. */
function Blanks({ items }: { items: Needed[] }) {
  const t = useT(papers);
  const name = useNeedName();
  const by = (sender: Sender) => items.flatMap((i) => {
    const unis = unisOf(i.for.filter((x) => senderOf(x.from.university.submit) === sender));
    return unis.length ? [{ doc: small(name(i)), unis: unis.map((u) => u.name).join(', ') }] : [];
  });
  const [staff, own] = [by('us'), by('student')];
  const list = (some: typeof staff) => some.map((x) => x.doc + (staff.length && own.length ? ` (${x.unis})` : '')).join(', ');
  return (
    <>
      {staff.length > 0 && <p className="small muted">{t('staff_fill', { docs: list(staff) })}</p>}
      {own.length > 0 && <p className="small muted">{t('own_fill', { docs: list(own) })}</p>}
    </>
  );
}

/** What sets this application apart from the others, and until when it has to come. */
function useStop({ apps, today }: Pick<Acts, 'apps' | 'today'>, all: Stop[]) {
  const f = useFmt();
  const due = useDue(apps, today);
  return (s: Stop) => {
    const a = apps.find((x) => x.id === s.id);
    const twin = all.some((x) => x !== s && x.university.id === s.university.id);
    const rush = !!a && isRush(a);
    const by = !rush && (a && isTight(a, today) ? a.close_on : s.send_by);
    return {
      which: a && twin && `${f.text(a.program.name)}, ${f.term(a.term)}`,
      when: <>{cap(due(s))}{by && by >= today && <>, <span className="nowrap">{f.until(by)}</span></>}</>,
      soon: rush || (by && daysBetween(today, by) <= 7),
    };
  };
}

function Stops({ fix, stops, ...acts }: { fix: Needed[]; stops: Stop[] } & Acts) {
  const t = useT(papers);
  const words = useStop(acts, stops);
  const broken = fix.some(isBroken);
  const now = broken ? undefined : stops.find((s) => s.left);
  // Many that ask for nothing of their own would hide those that do.
  const quiet = stops.filter((s) => !s.items.length);
  const rest = quiet.length > 3 ? quiet : [];
  return (
    <ol className="route col pa-line">
      {fix.length > 0 && (
        <li className={broken ? 'now bad' : 'done'}>
          <span className="st-dot" aria-hidden="true" />
          <h3 className="h3 pa-stop-fix">{t('fix')}</h3>
          <Lines items={fix} {...acts} />
        </li>
      )}
      {stops.filter((s) => !rest.includes(s)).map((s) => {
        const { which, when, soon } = words(s);
        return (
          <li key={s.id} className={s === now ? 'now' : s.left ? 'next' : 'done'}>
            <span className="st-dot" aria-hidden="true" />
            <Link className="pa-stop" to={`/apps/${s.id}`}>
              <Tile word={s.university.slug} size={44} />
              <div>
                <h3 className="h3">{s.university.name}</h3>
                {which && <p>{which}</p>}
                <p className={soon ? 'pa-soon' : 'muted'}>{soon && <Icon name="clock-countdown" size={18} />}<span>{when}</span></p>
              </div>
            </Link>
            {s.items.length > 0 && <Lines items={s.items} stop={s.id} {...acts} />}
            {!s.left
              ? <p className="pa-stop-end"><Ready /> <Link className="link" to={`/apps/${s.id}`}>{t('open_app')}</Link></p>
              : !s.items.length && <p className="pa-stop-end muted">{t('stop_above')}</p>}
          </li>
        );
      })}
      {rest.length > 0 && (
        <li className={rest.some((s) => s.left) ? 'next' : 'done'}>
          <span className="st-dot" aria-hidden="true" />
          <Fold title={t('stops_rest', { n: rest.length })}><Apps stops={rest} all={stops} mark {...acts} /></Fold>
        </li>
      )}
    </ol>
  );
}

const Ready = () => <span className="doc-state ok"><Icon name="check-circle/fill" size={18} />{useT(papers)('stop_ready')}</span>;

/** Applications that ask for nothing more, as plain lines; `mark` tells the ready ones from the others. */
function Apps({ stops, all, mark, ...acts }: { stops: Stop[]; all: Stop[]; mark?: boolean } & Pick<Acts, 'apps' | 'today'>) {
  const words = useStop(acts, all);
  return (
    <Rows>
      {stops.map((s) => {
        const { which, when } = words(s);
        return (
          <Row
            key={s.id} to={`/apps/${s.id}`} lead={<Tile word={s.university.slug} size={44} />} title={s.university.name}
            sub={<>{which && <>{which}<br /></>}{when}{mark && !s.left && <><br /><Ready /></>}</>}
          />
        );
      })}
    </Rows>
  );
}

/** Parts of the same paper stand under it with their short names. */
const isPart = (i: Needed, n: number, all: Needed[]) => n > 0 && i.part !== 'main' && all[n - 1].key.split(':')[0] === i.key.split(':')[0];
export function Lines({ items, stop, ...acts }: { items: Needed[]; /** The application they are listed under. */ stop?: number } & Acts) {
  const whom = (i: Needed) => i.for.map((x) => x.from.id).join();
  return items.length > 0 && (
    <div role="list" className="pa-lines">
      {items.map((i, n) => {
        const part = isPart(i, n, items);
        return <Line key={keyOf(i)} i={i} part={part} same={part && whom(items[n - 1]) === whom(i)} stop={stop} {...acts} />;
      })}
    </div>
  );
}

function Line({ i, part, same, stop, apps, today, next, waits, onUpload }: { i: Needed; part: boolean; /** For the same universities as the line above. */ same: boolean; stop?: number } & Acts) {
  const t = useT(papers);
  const f = useFmt();
  const name = useNeedName();
  const exams = useExams();
  const due = useDue(apps, today);
  const doc = useDocLink();
  const here = i.for.find((x) => x.from.id === stop);
  const from = here?.from ?? (i.for.length > 0 ? soonest(i) : undefined);
  const others = unisOf(i.for).filter((u) => u.id !== from?.university.id);
  // Several universities may say different things: all of it stands in the upload sheet.
  const said = f.text((here ?? (i.type === 'other' || i.for.length === 1 ? i.for[0] : undefined))?.note);
  const note = i.type === 'other' ? split(said)[1] : said || (i.tests && i.tests.length > 1 && exams(i.tests));
  const c = useT(choose);
  const first = next && keyOf(next) === keyOf(i);
  const broken = isBroken(i);
  const wanted = isWanted(i);
  const also = t('also', { list: others.map((u) => u.name).join(', ') });
  return (
    <div role="listitem" className={`row pa-row ${part ? 'pa-part' : ''}`}>
      <Icon name={DOC_ICON[i.type]} size={26} />
      <span className="row-main">
        <span className="row-title">{i.doc_id && !broken ? <Link className="pa-whole" to={doc(i.doc_id)}>{name(i, part)}</Link> : name(i, part)}</span>
        {broken && (i.reason ? <span className="doc-state bad pa-why"><Icon name="warning-circle/fill" size={18} />{i.reason}</span> : <DocState state={i.state} />)}
        {i.state === 'rejected' && !i.required && <span className="row-sub">{t('not_must')}</span>}
        {wanted && note && <span className="row-sub pa-note">{note}</span>}
        {wanted && i.usual && <span className="row-sub">{t('usual')}</span>}
        {wanted && from && !here && !same && (
          <span className="row-sub">
            {t(others.length ? 'for_more' : 'for_one', { uni: from.university.name, n: others.length })}{isMust(i) && `, ${due(from)}`}
          </span>
        )}
        {wanted && here && others.length > 0 && (
          <span className="pa-also" title={also}>
            {others.slice(0, others.length > 5 ? 4 : 5).map((u) => <Tile key={u.id} word={u.slug} size={20} />)}
            {others.length > 5 && <span className="small muted" aria-hidden="true">+{others.length - 4}</span>}
            <span className="sr">{also}</span>
          </span>
        )}
        {broken && i.doc_id && <Link className="link pa-see" to={doc(i.doc_id)}>{t('see_mine')}</Link>}
      </span>
      {waits?.has(keyOf(i)) ? <span className="doc-state"><Icon name="clock" size={18} />{c('held_waits')}</span> : wanted
        ? <Btn kind="soft" size="s" icon={broken ? 'swap' : 'upload-simple'} className={`pa-do pa-whole ${first ? 'pa-next' : ''}`} aria-label={`${name(i)}: ${t(broken ? 'replace' : 'upload')}`} onClick={() => onUpload(i)}>{t(broken ? 'replace' : 'upload')}</Btn>
        : <DocState state={i.state} />}
    </div>
  );
}

/** Whom this paper is for and what they say about it; stands in the upload sheet. */
export function Asked({ i }: { i: Needed }) {
  const t = useT(papers);
  const f = useFmt();
  if (!i.for.length) return null;
  const asks = [...new Map(i.for.map(({ from: { university: uni }, note }) => {
    const text = i.type === 'other' ? split(f.text(note))[1] : f.text(note);
    return [`${uni.id} ${text}`, { uni, text }] as const;
  })).values()];
  // Of many, those with nothing to say are only named.
  const silent = asks.length > 6 ? asks.filter((x) => !x.text) : [];
  return (
    <section className="stack g12">
      <h3 className="h3">{t('asked_by')}</h3>
      <ul className="stack g12">
        {asks.filter((x) => !silent.includes(x)).map(({ uni, text }) => (
          <li key={`${uni.id} ${text}`} className="pa-asked">
            <Tile word={uni.slug} size={32} />
            <span><b>{uni.name}</b>{text && <span>{text}</span>}</span>
          </li>
        ))}
        {silent.length > 0 && <li>{silent.map((x) => x.uni.name).join(', ')}</li>}
      </ul>
      {i.usual && <p className="muted">{t('usual')}</p>}
      {(i.original || i.after) && <p className="pa-original"><Icon name="envelope-simple" /><span>{t(i.original ? 'original' : 'after')}</span></p>}
    </section>
  );
}
