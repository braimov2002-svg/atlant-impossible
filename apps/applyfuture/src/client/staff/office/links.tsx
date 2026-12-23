// What the app is connected to. What works is one quiet line; what does not says what is missing and how to get it.
import type { ReactNode } from 'react';
import type { Connections } from '../../../shared/types';
import { useFmt, useT } from '../../context';
import { links } from '../../i18n/office';
import { Group } from '../../profile/group';
import { Banner, Btn, Fold, Meter, Show } from '../../ui/kit';
import { Google } from './google';
import { CLOUDFLARE, How, KeySteps, Out, State, Step, Value } from './how';
import { Mail } from './mail';
import { jobLate, roomLow, useLinks, useTroubles, type Trouble } from './troubles';

type Part = 'mail' | 'google' | 'push' | 'inbox' | 'files' | 'job';
const PARTS: Part[] = ['mail', 'google', 'push', 'inbox', 'files', 'job'];

export function LinksPart() {
  const t = useT(links);
  const { links: q, refused } = useLinks();
  const troubles = useTroubles() ?? [];
  const fix = troubles.length;
  const needs = (p: Part) => troubles.some((x: Trouble) => (x === 'room' ? 'files' : x) === p);
  return (
    <Show q={q} lines={10}>
      {(c) => {
        const unset = [c.mail, c.google, c.push, c.inbox].filter((x) => !x.on).length;
        const body: Record<Part, ReactNode> = { mail: <Mail c={c.mail} refused={refused} />, google: <Google c={c.google} />, push: <Push c={c.push} />, inbox: <Inbox c={c.inbox} />, files: <Files c={c.files} />, job: <Job at={c.job_at} /> };
        return (
          <div className="stack g24">
            <div>
              <h2 className="h2">{fix ? t('fix', { n: fix }) : unset ? t('can_more', { n: unset }) : t('all_on')}</h2>
              {fix + unset > 0 && <p className="muted">{t(fix ? 'fix_first' : 'lead')}</p>}
            </div>
            {/* What needs somebody comes first. */}
            <div>{[...PARTS].sort((a, b) => Number(needs(b)) - Number(needs(a))).map((p) => <Group key={p} title={t(p)} text={t(`${p}_for`)}>{body[p]}</Group>)}</div>
          </div>
        );
      }}
    </Show>
  );
}

function Push({ c }: { c: Connections['push'] }) {
  const t = useT(links);
  if (!c.on) {
    return (
      <>
        <State tone="off" word={t('off')}>{t('push_off')}</State>
        <Fold title={t('how')}><How><KeySteps names={['VAPID_PUBLIC', 'VAPID_PRIVATE']} works={(x) => x.push.on} /></How></Fold>
      </>
    );
  }
  return (
    <>
      <State tone="ok" word={t('on')}>{c.devices ? t('push_n', { n: c.devices }) : t('push_0')}</State>
      {!c.devices && <div><Btn kind="line" size="s" icon="bell" to="/settings">{t('push_mine')}</Btn></div>}
    </>
  );
}

function Inbox({ c }: { c: Connections['inbox'] }) {
  const t = useT(links);
  if (c.on) return <State tone="ok" word={t('on')}>{t('inbox_on', { domain: c.domain })}</State>;
  return (
    <>
      <State tone="off" word={t('off')}>{t('inbox_off')}</State>
      <Fold title={t('how')}><How><Step say={t('in_1')}><Out to={CLOUDFLARE}>{t('cf_site')}</Out></Step><Step say={t('in_2')} /><KeySteps names={['INBOX_DOMAIN']} value={t('in_value')} works={(x) => x.inbox.on} /></How></Fold>
    </>
  );
}

/** From here on the database takes no new papers (routes/documents.ts). */
const FULL = 420;
function Files({ c }: { c: Connections['files'] }) {
  const t = useT(links);
  const f = useFmt();
  const mb = (n: number) => (n < 1024 ? f.size(n * 1024 * 1024) : t('gb', { n: f.num(n / 1024, 1) }));
  if (!c.on) {
    return (
      <>
        <State tone="bad" word={t('bad')}>{t('files_off')}</State>
        <Fold open title={t('how')}><How><KeySteps names={['FILE_KEY']} works={(x) => x.files.on} /></How></Fold>
      </>
    );
  }
  const base = c.store === 'd1';
  const used = t('files_used', { limit: mb(c.limit_mb), used: mb(c.used_mb) });
  return (
    <>
      <State tone="ok" word={t('on')}>{t(base ? 'files_d1' : 'files_r2')}</State>
      <div className="stack g8 of-room"><Meter value={c.used_mb} max={c.limit_mb} label={used} /><p className="small tab-num">{used}</p></div>
      {roomLow(c) && <Banner tone="warn" title={t('files_near')}>{t(base ? 'files_near_text' : 'files_near_r2', { full: mb(FULL) })}</Banner>}
      <p className="muted">{t('files_key')}</p>
      {base && (
        <Fold open={roomLow(c)} title={t('files_how')}>
          <How>
            <Step say={t('r2_1')}><Out to={CLOUDFLARE}>{t('cf_site')}</Out></Step>
            <Step say={t('r2_2')}><Value text="applyfuture-files" /></Step>
            <Step say={t('r2_3')}><Value text={'"r2_buckets": [{ "binding": "FILES", "bucket_name": "applyfuture-files" }]'} /><p>{t('r2_after')}</p></Step>
          </How>
        </Fold>
      )}
    </>
  );
}

function Job({ at }: { at: string | null }) {
  const t = useT(links);
  const f = useFmt();
  if (!at) return <State tone="off" word={t('job_wait')}>{t('job_never')}</State>;
  if (!jobLate(at)) return <State tone="ok" word={t('on')}>{t('job_on', { ago: f.ago(at) })}</State>;
  return (
    <>
      <State tone="bad" word={t('job_late')}>{t('job_late_text', { ago: f.ago(at) })}</State>
      <Fold open title={t('job_how')}>
        <How>
          <Step say={t('job_1')}><Out to={CLOUDFLARE}>{t('cf_site')}</Out></Step>
          <Step say={t('job_2')}><Value text="7,17,27,37,47,57 * * * *" /></Step>
          <Step say={t('job_3')} />
        </How>
      </Fold>
    </>
  );
}
