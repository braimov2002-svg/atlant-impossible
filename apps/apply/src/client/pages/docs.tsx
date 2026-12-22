import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Part } from '../../shared/checklist';
import { tashkentToday } from '../../shared/dates';
import type { DocType, TeachLang } from '../../shared/names';
import type { AppRow, DocInfo, Needed } from '../../shared/types';
import { useFmt, useT } from '../context';
import { useGet } from '../data';
import { papers } from '../i18n/papers';
import { useProfile } from '../matches';
import { SEVERAL, Which } from '../papers/add';
import { Answer } from '../papers/answer';
import { useDrop } from '../papers/drop';
import { Mine } from '../papers/mine';
import { Asked, NeededList } from '../papers/needed';
import { canReplace, Opened } from '../papers/opened';
import { isBroken, isOpen, keyOf, lineOf, planOf, stateOf, titleOf, type Known, type Place } from '../papers/plan';
import { Arrived, forgetShared, readShared, type Came } from '../papers/shared';
import { go, setQuery, useRoute } from '../router';
import { useDocName, useNeeded } from '../ui/docs';
import { Sheet } from '../ui/float';
import { Banner, Btn, Icon, Page, Section, Show, Tabs } from '../ui/kit';
import { UploadSheet, type UploadWhat } from '../ui/upload';
import { useMedia } from '../ui/viewer';
import '../css/papers.css';

export default function Docs() {
  const t = useT(papers);
  const needed = useNeeded();
  const apps = useGet<{ applications: AppRow[] }>('/applications');
  const docs = useGet<{ documents: DocInfo[] }>('/documents');
  const profile = useProfile();
  const all = [needed, apps, docs, profile];
  if (!needed.data || !apps.data || !docs.data || !profile.data) {
    const error = all.find((q) => q.error)?.error;
    return <Page title={t('docs')}><Show q={{ data: undefined, error, loading: !error, reload: async () => void (await Promise.all(all.map((q) => q.reload()))) }} lines={8}>{() => null}</Show></Page>;
  }
  return <Papers needed={needed.data.needed} apps={apps.data.applications} docs={docs.data.documents} profile={profile.data.profile} reload={docs.reload} />;
}

/** What is being handed in. */
interface Up {
  what: UploadWhat;
  about?: ReactNode;
  /** The line of the list it was started from, and where that line stands. */
  item?: Needed;
  place?: Place;
  files?: Came[];
}

function Papers({ needed, apps, docs, profile, reload }: Known & { reload: () => Promise<void> }) {
  const t = useT(papers);
  const f = useFmt();
  const name = useDocName();
  const { path, query } = useRoute();
  const wide = useMedia('(min-width: 1100px)');
  const today = tashkentToday();
  const [done, setDone] = useState<ReadonlyMap<string, Place>>(new Map());
  const [last, setLast] = useState('');
  const [up, setUp] = useState<Up | null>(null);
  const [adding, setAdding] = useState(false);
  const plan = useMemo(() => planOf({ needed, apps, docs, profile }, today, done), [needed, apps, docs, profile, today, done]);
  const line = lineOf(plan);
  // One after another: the next one is the first that is open after the one just uploaded.
  const next = line.slice(line.findIndex((i) => keyOf(i) === last) + 1).find((i) => plan.open.includes(i)) ?? plan.open[0];

  const openId = Number(query.get('doc'));
  /** Its new version is on the way: until then the old one stays in view. */
  const [swapping, setSwapping] = useState(false);
  const kept = useRef<DocInfo>(undefined);
  const found = docs.find((d) => d.id === openId);
  kept.current = found ?? kept.current;
  const opened = found ?? (swapping ? kept.current : undefined);
  /** Opened from this page: then «back» closes it. */
  const inside = useRef(false);
  const before = useRef(openId);
  useEffect(() => {
    if (!openId) {
      inside.current = false;
      setUp(null); // «back» also leaves what was to take its place
    } else if (!before.current) inside.current = true;
    before.current = openId;
  }, [openId]);
  const close = () => (inside.current ? history.back() : setQuery({ doc: null }));
  const removed = () => {
    setLast('');
    close();
  };

  /** Files that came by themselves and wait to be named. */
  const [came, setCame] = useState<Came[] | null>(null);
  const begin = (paper: { type: DocType; part?: Part; langs?: TeachLang[]; title?: string }, old: DocInfo | undefined, more: Omit<Up, 'what'>) => {
    const ended = (old && stateOf(old, today) === 'expired' && old.expires_on) || undefined;
    setUp({
      ...more,
      what: {
        ...paper, replaces: old?.id,
        reason: ended ? t('ended', { day: f.day(ended) }) : old?.status === 'rejected' ? old.reason : undefined,
        expires: (paper.type === 'passport' && profile.person.passport_expires) || ended,
      },
    });
  };
  const start = (i: Needed, files?: Came[]) => {
    const old = isBroken(i) ? docs.find((d) => d.id === i.doc_id) : undefined;
    const place = old ? 'fix' : plan.later.includes(i) ? 'later' : plan.extra.includes(i) ? 'extra' : 'line';
    begin({ type: i.type, part: i.part, langs: i.langs, title: old?.title || (i.type === 'other' ? titleOf(f.text(i.note)) : '') }, old, { item: i, place, files, about: <Asked i={i} /> });
  };
  const needFor = (d: DocInfo) => plan.items.find((i) => i.doc_id === d.id);
  const swap = (d: DocInfo, files?: Came[]) => {
    const need = needFor(d);
    const hints = [t('takes_place'), d.status === 'verified' && t('swap_checked'), d.used > 0 && t('swap_used')].filter(Boolean).join(' ');
    begin({ type: d.type, part: d.part, langs: d.lang ? [d.lang as TeachLang] : undefined, title: d.title }, d, { files, about: <><p className="muted">{hints}</p>{need && <Asked i={need} />}</> });
  };
  /** Any paper, whether somebody asks for it or not. */
  const choose = (type: DocType, part: Part, files?: Came[]) => {
    // Into which language, and which «other» one, only the person knows.
    if (part === 'translation' || type === 'other') return begin({ type, part }, undefined, { files });
    const need = plan.items.find((i) => i.type === type && i.part === part && (i.state === 'missing' || i.state === 'optional' || (isBroken(i) && !SEVERAL.includes(type))));
    if (need) return start(need, files);
    const old = SEVERAL.includes(type) ? undefined : docs.find((d) => d.type === type && d.part === part);
    old ? swap(old, files) : begin({ type, part }, undefined, { files });
  };

  const sharing = path === '/share' || query.has('shared');
  useEffect(() => {
    if (sharing) void readShared().catch(() => []).then(setCame);
  }, [sharing]);
  const over = useDrop((files) => setCame(files.map((file, i) => ({ key: `${i}`, file }))));
  const forget = () => {
    setCame(null);
    void forgetShared();
    if (sharing) path === '/share' ? void go('/docs', { replace: true }) : setQuery({ shared: null });
  };

  const latest = useRef(() => {});
  latest.current = () => next && start(next);
  const uploaded = (id: number) => {
    const { item, place, files, what } = up!;
    if (item && place) {
      setDone(new Map(done).set(keyOf(item), place));
      setLast(keyOf(item));
    }
    if (files) {
      const gone = files.map((x) => x.key);
      const left = came!.filter((x) => !gone.includes(x.key));
      if (left.length) {
        setCame(left);
        void forgetShared(gone);
      } else forget();
    }
    if (what.replaces === openId) {
      setSwapping(true);
      void reload().then(() => {
        setQuery({ doc: String(id) });
        setSwapping(false);
      });
    }
  };
  // The button that was pressed is gone now: go on to the next one, or up to the answer.
  const seen = useRef('');
  const lastItem = line.find((i) => keyOf(i) === last);
  useEffect(() => {
    if (!last || seen.current === last || (lastItem && isOpen(lastItem))) return;
    seen.current = last;
    if (document.activeElement !== document.body) return;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    const button = document.querySelector<HTMLElement>('.pa-next');
    button?.focus({ preventScroll: true });
    if (button) button.scrollIntoView({ block: 'center', behavior });
    else window.scrollTo({ top: 0, behavior });
  }, [last, lastItem]);

  const add = () => setAdding(true);
  const list = <NeededList plan={plan} bare={!wide} apps={apps} today={today} next={next} onUpload={(i) => start(i)} />;
  const mine = <Mine docs={docs} today={today} openId={wide ? openId : 0} beside={wide} onAdd={add} />;
  const tab = query.get('tab') === 'mine' ? 'mine' : 'need';
  const others = plan.open.filter((i) => !up?.item || keyOf(i) !== keyOf(up.item));
  const replace = opened && canReplace(opened) && <Btn kind={isBroken({ state: stateOf(opened, today) }) ? 'main' : 'line'} icon="swap" onClick={() => swap(opened)}>{t('replace')}</Btn>;

  const beside = wide ? opened : undefined;

  return (
    <Page
      title={beside ? name(beside) : t('docs')} back={beside && '/docs'}
      aside={wide && <Section title={t('mine')} action={docs.length > 0 && <Btn kind="soft" size="s" icon="plus" aria-label={t('add_other')} onClick={add}>{t('add')}</Btn>}>{mine}</Section>}
    >
      {openId > 0 && !opened && <Banner title={t('gone')}>{t('gone_text')}</Banner>}
      {beside ? <Opened key={beside.id} d={beside} need={needFor(beside)} today={today} replace={replace && <div>{replace}</div>} onGone={removed} /> : (
        <>
          <Answer plan={plan} apps={apps} today={today} next={next} onNext={() => latest.current()} />
          {wide ? list : line.length > 0 ? (
            <>
              <Tabs label={t('docs')} value={tab} onChange={(k) => setQuery({ tab: k === 'mine' ? k : null })} tabs={[{ key: 'need', label: t('tab_need'), count: plan.open.length }, { key: 'mine', label: t('tab_mine'), count: docs.length }]} />
              {tab === 'mine' ? mine : list}
            </>
          ) : <>{list}<Section title={t('mine')}>{mine}</Section></>}
        </>
      )}
      {!wide && opened && <Sheet title={name(opened)} onClose={close} foot={replace} wide tall><Opened key={opened.id} d={opened} need={needFor(opened)} today={today} onGone={removed} /></Sheet>}
      {adding && <Which title={t('which')} docs={docs} today={today} onClose={() => setAdding(false)} onPick={(type, part) => { setAdding(false); choose(type, part); }} />}
      {over && <div className="pa-drop"><p><Icon name="upload-simple" size={48} /><b className="h2">{t('drop_here')}</b></p></div>}
      {came && !up && !adding && (
        <Arrived
          key={came.length} came={came} docs={docs} open={plan.open} today={today} onClose={forget} onAdd={() => { forget(); add(); }}
          onNeed={start} onPick={choose}
        />
      )}
      {up && (
        <UploadSheet
          what={up.what} about={up.about} files={up.files?.map((x) => x.file)} onDone={uploaded} onClose={() => setUp(null)}
          next={others.length > 0 ? { label: t('next_is'), run: () => latest.current() } : undefined}
        />
      )}
    </Page>
  );
}
