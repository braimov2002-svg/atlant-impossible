// The results and the questionnaire on another page than their own: our staff see there what a student would see once
// everything that is entered is confirmed (staff/data/preview). Whoever finds one here takes the catalog and the answers
// from it, and leads where it says; on every other page there is none.
import { createContext, useContext, type ReactNode } from 'react';
import type { Found } from '../shared/find';
import type { Country } from '../shared/names';
import type { Question } from '../shared/profile';
import type { Catalog, CatalogHead, CatalogUniversity } from '../shared/types';
import type { Query } from './data';
import type { Person } from './matches';

export interface Given {
  head: Query<CatalogHead>;
  catalog: Query<Catalog>;
  /** Countries whose institutions could not be read; the page says so itself. */
  unread: Country[];
  person: Person;
  /** The address of the results. */
  page: string;
  /** Where a programme, and the answer to a question, is found. */
  program: (f: Pick<Found, 'university' | 'base'>) => string;
  ask: (q: Question) => string;
  /** What stands at the end of a line, where students have their star. */
  end: (u: CatalogUniversity) => ReactNode;
}
export const GivenBox = createContext<Given | null>(null);
export const useGiven = () => useContext(GivenBox);
