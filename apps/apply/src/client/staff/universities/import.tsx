// Universities out of a file: what is in it, what is wrong with it, and what became of it.
import { useRef, useState } from 'react';
import { checkUniversity, type University } from '../../../shared/catalog';
import { api } from '../../api';
import { useT } from '../../context';
import { useAction } from '../../data';
import { unis } from '../../i18n/universities';
import { Sheet } from '../../ui/float';
import { Banner, Btn, ErrorLine, Facts, Fold, Meter } from '../../ui/kit';
import { refresh } from './check';
import { Wrong } from './fields';
import { useUniversities } from './list';
import { useSay, type Problem } from './say';

/** So many go to the server at a time. */
const PART = 25;
interface Bad { name: string; problems: Problem[] }
interface File { good: University[]; bad: Bad[] }
type Counts = Record<'added' | 'updated' | 'same' | 'kept', number>;
const NONE: Counts = { added: 0, updated: 0, same: 0, kept: 0 };

/** The file saved here, a plain list, or one university alone. */
function listOf(text: string): any[] {
  try {
    const x = JSON.parse(text);
    return [x?.universities, x].find(Array.isArray) ?? (x?.slug ? [x] : []);
  } catch {
    return [];
  }
}

export function Import({ onClose }: { onClose: () => void }) {
  const t = useT(unis);
  const say = useSay();
  const input = useRef<HTMLInputElement>(null);
  const act = useAction();
  const known = useUniversities().data?.universities ?? [];
  const [file, setFile] = useState<File | 'bad' | null>(null);
  const [done, setDone] = useState<{ n: number; counts: Counts; kept: string[] } | null>(null);

  const read = async (x: globalThis.File | undefined) => {
    if (!x) return;
    act.clear();
    setDone(null);
    const list = listOf(await x.text());
    const out: File = { good: [], bad: [] };
    const seen = new Set<unknown>();
    list.forEach((u, i) => {
      const wrong = checkUniversity(u);
      if (u?.slug && seen.has(u.slug)) wrong.push('slug: is in the list twice');
      seen.add(u?.slug);
      if (wrong.length) out.bad.push({ name: typeof u?.name === 'string' && u.name ? u.name : t('f_nameless', { n: i + 1 }), problems: wrong.map((x) => say.problem(x, u)) });
      else out.good.push(u);
    });
    setFile(list.length ? out : 'bad');
  };
  const load = (good: University[]) =>
    act.run(async () => {
      const kept = good.filter((u) => known.some((x) => x.edited && x.slug === u.slug)).map((u) => u.name);
      let now = { n: 0, counts: NONE, kept };
      setDone(now);
      try {
        for (let i = 0; i < good.length; i += PART) {
          const part = good.slice(i, i + PART);
          const got = await api<Counts>('POST', '/admin/catalog/import', { universities: part });
          now = { ...now, n: i + part.length, counts: { added: now.counts.added + got.added, updated: now.counts.updated + got.updated, same: now.counts.same + got.same, kept: now.counts.kept + got.kept } };
          setDone(now);
        }
      } finally {
        refresh();
      }
    });

  const whole = file !== null && file !== 'bad' ? file : null;
  const total = whole?.good.length ?? 0;
  const ready = !!done && !act.busy && !act.error;
  return (
    <Sheet
      title={t('import')} onClose={() => !act.busy && onClose()}
      foot={
        ready ? <Btn onClick={onClose}>{t('done')}</Btn>
          : !act.busy && (
            <>
              {whole && <Btn kind="line" onClick={() => input.current!.click()}>{t('f_other')}</Btn>}
              {whole ? total > 0 && <Btn icon="upload-simple" onClick={() => void load(whole.good)}>{t('f_load', { n: total })}</Btn> : <Btn icon="folder-simple" onClick={() => input.current!.click()}>{t('f_choose')}</Btn>}
            </>
          )
      }
    >
      <div className="stack g20">
        <input ref={input} type="file" accept=".json,application/json" hidden onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
        {!whole && <p>{t('f_text')}</p>}
        {file === 'bad' && <Banner tone="bad">{t('f_bad')}</Banner>}
        {whole && !done && <div className="stack g8"><p className="h3" role="status">{t('f_found', { n: total + whole.bad.length })}</p>{total > 0 && <p>{t('f_rules')}</p>}</div>}
        {done && !ready && (
          <div className="stack g8" role="status">
            <p>{t('f_going', { done: done.n, total })}</p>
            <Meter value={done.n} max={total} label={t('import')} />
          </div>
        )}
        {act.error ? <>{!!done?.n && <p>{t('f_broken')}</p>}<ErrorLine error={act.error} /></> : null}
        {ready && (
          <div className="stack g8" role="status">
            <p className="h3">{t('f_done')}</p>
            <Facts items={(['added', 'updated', 'same', 'kept'] as const).map((k) => [t(`f_${k}`), done.counts[k] || null])} />
            {done.counts.kept > 0 && done.kept.length === done.counts.kept && <p className="small muted">{done.kept.join(', ')}</p>}
          </div>
        )}
        {whole && whole.bad.length > 0 && (
          <section className="stack g8">
            <Wrong>{t(ready ? 'f_problems' : 'f_wrong', { n: whole.bad.length })}</Wrong>
            {whole.bad.map((x, i) => (
              <Fold key={i} title={<>{x.name} <small className="muted">{t('f_n', { n: x.problems.length })}</small></>} open={whole.bad.length === 1}>
                <ul className="un-wrongs">{x.problems.map((p, j) => <li key={j}><b>{p.place}</b> {p.text}{p.raw && <small className="muted"> {p.raw}</small>}</li>)}</ul>
              </Fold>
            ))}
          </section>
        )}
      </div>
    </Sheet>
  );
}
