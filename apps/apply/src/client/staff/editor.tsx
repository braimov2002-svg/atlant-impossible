// One university: everything the app knows about it, as a form for somebody who has never seen a data file.
import { useEffect, useState } from 'react';
import type { PageProps } from '../app';
import { ApiError } from '../api';
import { useFmt, useT } from '../context';
import { useGet } from '../data';
import { unis } from '../i18n/universities';
import { useWide } from '../places/wide';
import { Sheet } from '../ui/float';
import { Banner, Btn, Empty, Icon, Page, Show } from '../ui/kit';
import { Check, fileOf, type UniFile } from './universities/check';
import { DraftCtx, type Part } from './universities/draft';
import { useEditing } from './universities/editing';
import { General } from './universities/general';
import { useUniversities } from './universities/list';
import { PartName, Parts, State, Trouble } from './universities/parts';
import { ProgramForm, ProgramMenu } from './universities/program';
import { Clash, Review } from './universities/save';
import { useShelf } from './universities/shelf';
import { Sources } from './universities/sources';
import '../css/universities.css';

export default function Editor({ params }: PageProps) {
  const t = useT(unis);
  const fresh = params.id === 'new';
  const q = useGet<UniFile>(fresh ? null : fileOf(Number(params.id)));
  if (fresh || q.data) return <Desk file={q.data ?? null} />;
  return (
    <Page title={t('catalog')} back="/staff/catalog">
      {q.error instanceof ApiError && q.error.code === 'not_found'
        ? <Empty icon="magnifying-glass" title={t('gone')} action={<Btn to="/staff/catalog">{t('to_list')}</Btn>}>{t('gone_text')}</Empty>
        : <Show q={q} lines={10}>{() => null}</Show>}
    </Page>
  );
}

function Desk({ file }: { file: UniFile | null }) {
  const t = useT(unis);
  const f = useFmt();
  const wide = useWide();
  const e = useEditing(file);
  const { draft, part } = e;
  const { u } = draft;
  const apps = useUniversities(!!file).data?.universities.find((x) => x.id === file?.id)?.applications ?? 0;
  const shelf = useShelf(file, apps, () => e.leave('/staff/catalog'), e.refuse);
  const [sheet, setSheet] = useState<'parts' | 'check' | null>(null);
  const name = file ? e.was.name : t('new_uni');
  useEffect(() => {
    document.title = `${name} — Atlant Apply`;
  }, [name]);

  const list: Part[] = ['general', 'sources', ...u.programs.keys()];
  const next = list[list.indexOf(part) + 1];
  const wrong = e.tried ? e.problems : [];
  const show = (x: Part) => {
    setSheet(null);
    e.show(x);
  };
  const add = () => {
    setSheet(null);
    e.addProgram();
  };
  const parts = <Parts part={part} show={show} onAdd={add} />;
  const menu = typeof part === 'number' && <ProgramMenu i={part} show={show} />;
  const state = file && <State file={file} apps={apps} check={!e.dirty && <Btn kind="soft" size="s" onClick={() => setSheet('check')}>{t('compare')}</Btn>} />;
  return (
    <DraftCtx value={draft}>
      <Page title={<span className="un-name">{name}</span>} back="/staff/catalog" actions={shelf}>
        <div className="un-desk">
          {wide
            ? <div className="un-side">{parts}{state}</div>
            : (
              <div className="un-strip">
                <h2>
                  <button type="button" aria-haspopup="dialog" onClick={() => setSheet('parts')}>
                    <span><b><PartName part={part} /></b><small>{t('part_of', { n: list.indexOf(part) + 1, total: list.length })}</small></span>
                    <Icon name="caret-down" size={20} />
                  </button>
                </h2>
                {menu}
              </div>
            )}
          {/* Enter saves what was changed. In a new one it would only name all that is still empty. */}
          <form className="un-main" noValidate onSubmit={(x) => { x.preventDefault(); if (file && e.dirty) e.save(); }}>
            {e.news && <Banner tone="warn" title={t('clash_who', { name: e.news.edited_by?.name || t('somebody') })} action={<Btn kind="line" size="s" onClick={e.openClash}>{t('clash_see')}</Btn>}>{t('clash_keep')}</Banner>}
            <div ref={e.top} tabIndex={-1} className="un-top stack g20">
              {wrong.length > 0 && <Trouble list={wrong} lead={e.lead} />}
              {!wide && part === 'general' && state}
              <div>
                {wide && <div className="section-head un-part-head"><h2 className="h2"><PartName part={part} /></h2>{menu}</div>}
                <p className="muted">{t(part === 'sources' ? 'sources_text' : 'leave_empty')}</p>
              </div>
            </div>
            <div key={`${e.rev} ${part}`}>{part === 'general' ? <General /> : part === 'sources' ? <Sources /> : <ProgramForm i={part} />}</div>
            <div className="un-onward">
              {next !== undefined
                ? <Btn kind="soft" onClick={() => show(next)}>{t('next_part')} <PartName part={next} /></Btn>
                : <span data-at="programs"><Btn kind="soft" icon="plus" onClick={add}>{t('add_program')}</Btn></span>}
            </div>
            {(e.dirty || !file) && (
              <div className="un-dock">
                <p className="small muted" role="status">{e.dirty && t('dirty')}</p>
                {e.dirty && file && <Btn kind="line" onClick={e.undo}>{t('undo')}</Btn>}
                {file ? <Btn type="submit">{t('to_review')}</Btn> : <Btn onClick={e.save}>{t('add')}</Btn>}
              </div>
            )}
          </form>
        </div>
      </Page>

      {sheet === 'parts' && <Sheet title={t('parts')} onClose={() => setSheet(null)}>{parts}</Sheet>}
      {sheet === 'check' && file && <Check id={file.id} name={e.was.name} left={0} onNext={() => setSheet(null)} onClose={() => setSheet(null)} />}
      {e.review && (
        <Review
          was={file && e.was} now={e.mine} shown={!file || file.active} apps={apps} compared={e.compared} onCompared={e.setCompared}
          busy={e.busy} error={e.error} onSave={e.store} onClose={e.closeReview}
        />
      )}
      {e.clash && (
        <Clash
          was={e.clash.was} mine={e.clash.mine} theirs={e.clash.now.data} who={e.clash.now.edited_by?.name || t('somebody')} ago={f.ago(e.clash.now.updated_at)}
          compared={e.compared} onCompared={e.setCompared} busy={e.busy} error={e.error} onSave={e.saveBoth} onBack={e.closeClash}
        />
      )}
    </DraftCtx>
  );
}
