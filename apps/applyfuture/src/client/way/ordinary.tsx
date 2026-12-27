// One question of the questionnaire, asked here: the same words, the same answers. It comes with the first press.
import type { Question } from '../../shared/profile';
import type { TestKey } from '../../shared/names';
import { ASK } from '../answers/questions';
import { DraftBox, tell, useDraft } from '../profile/draft';
import { ErrorLine } from '../ui/kit';
import { Certificates } from './certs';
import type { MyWay } from './use';

export function Ordinary({ q, me, test }: { q: Question; me: MyWay; test?: TestKey }) {
  const Ask = ASK[q];
  return (
    <DraftBox info={{ profile: me.profile }}>
      {q === 'certs' ? <Proofs test={test} /> : <Ask />}
      <Failed />
    </DraftBox>
  );
}
function Failed() {
  const { state, error } = useDraft();
  return state === 'failed' ? <ErrorLine error={error} /> : null;
}
function Proofs({ test }: { test?: TestKey }) {
  const { p } = useDraft();
  const { unsure } = p.extra;
  return <div className="qk" data-q="certs"><Certificates p={p} begin={test} say={(q, a) => tell(unsure.includes(q) ? { ...a, extra: { ...a.extra, unsure: unsure.filter((x) => x !== q) } } : a)} /></div>;
}
