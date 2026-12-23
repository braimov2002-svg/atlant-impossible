// Two ways, two sets of words: where the student submits an application themselves, nothing may say that we do.
import { useMemo } from 'react';
import { senderOf } from '../../shared/status';
import type { AppRow } from '../../shared/types';
import { useApp } from '../context';
import { translator, type Texts, type Tr } from '../i18n';
import { applications } from '../i18n/applications';
import { common } from '../i18n/common';
import { own } from '../i18n/own';

type Of = Pick<AppRow, 'university'>;
export const isOwn = (a: Of) => senderOf(a.university.submit) === 'student';
/** Where the student hands it in: «on the university's site», «by email». */
export const whereOf = (t: Tr<typeof own>, a: Pick<AppRow, 'program'>) => t(`at_${a.program.method || 'open'}`);

/** The words about one application. What `theirs` has under the same name stands in the place of `ours` where the student submits. */
export function useWays<A extends Texts, B extends Texts>(ours: A, theirs: B): (a: Of) => Tr<A & B & typeof common> {
  const { lang } = useApp();
  return useMemo(() => {
    const [student, us] = [[theirs, ours, common], [ours, theirs, common]].map((dicts) => translator<A & B & typeof common>(lang, ...dicts));
    return (a) => (isOwn(a) ? student : us);
  }, [lang, ours, theirs]);
}
export const useWords = () => useWays(applications, own);
