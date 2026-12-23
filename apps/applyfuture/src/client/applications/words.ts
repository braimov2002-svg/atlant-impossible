// Two ways, two sets of words: where the student submits an application themselves, nothing may say that we do.
import { useMemo } from 'react';
import { senderOf } from '../../shared/status';
import type { AppRow } from '../../shared/types';
import { useApp } from '../context';
import { translator, type Tr } from '../i18n';
import { applications } from '../i18n/applications';
import { common } from '../i18n/common';
import { own } from '../i18n/own';

type Of = Pick<AppRow, 'university'>;
export const isOwn = (a: Of) => senderOf(a.university.submit) === 'student';
/** Where the student hands it in: «on the university's site», «by email». */
export const whereOf = (t: Tr<typeof own>, a: Pick<AppRow, 'program'>) => t(`at_${a.program.method || 'open'}`);

/** The words of one application. What `own` has under the same name stands in the place of ours. */
export function useWords(): (a: Of) => Tr<typeof applications & typeof own & typeof common> {
  const { lang } = useApp();
  return useMemo(() => {
    const [theirs, ours] = [[own, applications, common], [applications, own, common]].map((dicts) => translator<typeof applications & typeof own & typeof common>(lang, ...dicts));
    return (a) => (isOwn(a) ? theirs : ours);
  }, [lang]);
}
