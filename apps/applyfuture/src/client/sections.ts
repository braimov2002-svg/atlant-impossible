// The parts of the profile page: /profile/study and so on.
export const SECTIONS = ['goals', 'study', 'certs', 'person', 'family'] as const;
export type Section = (typeof SECTIONS)[number];

/** 'school.grade' → 'study': the part where a field is filled in. */
export const sectionOf = (path: string): Section => {
  const key = path.split('.')[0];
  return key === 'school' || key === 'uni' ? 'study' : key === 'no_certs' ? 'certs' : (SECTIONS as readonly string[]).includes(key) ? (key as Section) : 'person';
};
