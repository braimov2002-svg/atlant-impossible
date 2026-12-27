// Between the results and the applications: for every chosen university its programme and intake, then one list of papers
// for all of them, and one button that prepares the applications. A guest sees the same; only the button asks them to register.
import { useEffect, useRef } from 'react';
import { countOf } from '../../shared/choose';
import { Bar } from '../choose/bar';
import { Bring } from '../choose/bring';
import { usePrepare } from '../choose/prepare';
import { PaperList } from '../choose/papers';
import { changeChoice, dropChoice } from '../choose/store';
import { Uni } from '../choose/unis';
import { useMyChoice } from '../choose/use';
import { useApp, useErrorText, useT } from '../context';
import { useGuest } from '../guest';
import { choose } from '../i18n/choose';
import { common } from '../i18n/common';
import { go, setQuery, useRoute } from '../router';
import { toast } from '../ui/float';
import { Banner, Btn, Empty, ErrorLine, Page, Skeleton } from '../ui/kit';
import '../css/choose.css';

/** Comes back from registering: then nobody has to press a second time. */
const BACK = `/register?next=${encodeURIComponent('/choose?go=1')}`;

export default function Choose() {
  const t = useT(choose);
  const c = useT(common);
  const error = useErrorText();
  const { user, online } = useApp();
  const guest = useGuest();
  const mine = useMyChoice();
  const { chosen, papers, starts, today, none, failed, reload } = mine;
  const { now, failed: wrong, run } = usePrepare();
  const asked = useRoute().query.has('go');
  const make = starts.filter((s) => s.kind === 'make');
  const can = starts.filter((s) => s.kind !== 'wait');

  /** They may have gone elsewhere while it was under way: then nobody pulls them back. */
  const here = useRef(true);
  useEffect(() => (here.current = true, () => void (here.current = false)), []);
  const prepare = async () => {
    const { done, all } = await run(starts);
    // As long as one is missing the choice stands here whole: it says which, and why.
    if (!all) return;
    if (here.current) await go(`/docs?made=${done.length}`);
    else toast(t('made', { n: done.length }));
    dropChoice(done);
  };
  const open = async () => {
    const done = starts.flatMap((s) => (s.kind === 'have' ? [s.chosen.university.id] : []));
    await go('/docs');
    dropChoice(done);
  };
  // What they answered as a guest has to be in the profile first (app.tsx): the choice is counted from it.
  const start = asked && !!chosen && !now && (user ? user.role !== 'student' || !guest : false);
  useEffect(() => {
    if (!start) return;
    setQuery({ go: null });
    if (user?.role === 'student' && make.length) void prepare();
  }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  // What stands here now is what gets prepared: after registering nothing is counted anew behind their back.
  const register = () => {
    for (const s of starts) if (s.kind === 'make') {
      const { id } = s.chosen.university;
      changeChoice(id, { program: s.body.program_code });
      if (s.body.term) changeChoice(id, { term: s.body.term });
    }
    void go(BACK);
  };
  /** Whoever has an application under way finds its next step on the home page: the results stand behind this address. */
  const results = user ? '/?way=1&at=results' : '/?at=results';
  const box = useRef<HTMLDivElement>(null);
  const toList = () => {
    const head = box.current?.querySelector<HTMLElement>('.ch-list > h2');
    head?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    head?.focus({ preventScroll: true });
  };

  const page = (body: React.ReactNode) => <Page title={t('title')} back={results}>{body}</Page>;
  if (none) return page(<Empty icon="buildings" title={t('none')} action={<Btn to={results}>{t('none_btn')}</Btn>}>{t('none_text')}</Empty>);
  if (failed) return page(<div className="stack g12"><ErrorLine error={failed} /><div><Btn kind="line" icon="arrow-clockwise" onClick={() => void reload()}>{c('retry')}</Btn></div></div>);
  if (!chosen) return page(<div role="status" aria-label={c('loading')}><Skeleton lines={8} /></div>);

  const { need } = countOf(papers);
  const lost = [...wrong].flatMap(([id, e]) => { const u = chosen.find((x) => x.university.id === id)?.university; return u ? [{ u, e }] : []; });
  return page(
    <div className="ch" ref={box}>
      <Bring />
      <div className="ch-both">
        <section className="ch-unis" aria-label={t('unis')}>
          <h2 className="h2">{t('unis')}</h2>
          <ul>{chosen.map((x, i) => { const s = starts[i]; return <Uni key={x.university.id} c={x} app={s?.kind === 'have' ? s.app.id : undefined} />; })}</ul>
          <div><Btn kind="soft" icon="plus" to={results}>{t('back_to')}</Btn></div>
        </section>
        <PaperList papers={papers} unis={chosen.length} today={today} />
      </div>
      {lost.length > 0 && !now && (
        <div>
          <Banner tone="bad" title={t('failed', { n: lost.length })} action={can.length > make.length && <Btn kind="line" size="s" onClick={() => void open()}>{t('to_docs')}</Btn>}>
            <ul className="ch-lost">{lost.map(({ u, e }) => <li key={u.id}><b>{u.name}</b>: {error(e)}</li>)}</ul>
            <p>{t(can.length > make.length ? 'failed_text' : 'failed_all')}</p>
          </Banner>
        </div>
      )}
      {can.length > 0 && (
        <p className="ch-note">{t(user && user.role !== 'student' ? 'staff_only' : user ? 'prepare_note' : 'prepare_guest')}</p>
      )}
      {can.length > 0 && (
        <Bar end label={t('title')}>
          {need > 0 && !now && <button type="button" className="link ch-to" onClick={toList}>{t('need_n', { n: need })}</button>}
          <p role="status">{now && t('making', now)}</p>
          {user && user.role !== 'student' ? null
            : !user ? <Btn size="l" onClick={register}>{t(can.length > 1 ? 'prepare' : 'prepare_one')}</Btn>
            : make.length ? <Btn size="l" busy={!!now} disabled={!online} onClick={() => void prepare()}>{lost.length ? t('again') : t(make.length > 1 ? 'prepare' : 'prepare_one')}</Btn>
            : <Btn size="l" icon="upload-simple" onClick={() => void open()}>{t('prepare_open')}</Btn>}
        </Bar>
      )}
    </div>,
  );
}
