// What the profile lacks for one application, and what stands in it but cannot be right.
import { profileProblems } from '../../shared/profile';
import { useT } from '../context';
import { applications } from '../i18n/applications';
import { fields, problems, sections, type FieldPath } from '../i18n/fields';
import { useProfile } from '../matches';
import { sectionOf } from '../sections';
import { Icon, Row, Rows, Section } from '../ui/kit';

/** Of the missing fields those that are filled in, each with what is wrong about it. */
export function useWrong(missing: string[]) {
  const say = useT(problems);
  const profile = useProfile().data?.profile;
  const found = Object.entries(profile ? profileProblems(profile) : {});
  return new Map(missing.flatMap((at) => {
    const code = found.find(([path]) => path === at || path.startsWith(`${at}.`))?.[1];
    return code ? [[at, say(code)] as const] : [];
  }));
}

/** By the part of the profile where each of them is filled in. */
export function Fields({ missing }: { missing: string[] }) {
  const t = useT(applications);
  const field = useT(fields);
  const section = useT(sections);
  const wrong = useWrong(missing);
  const name = (path: string) => field(path as FieldPath);
  return (
    <Section title={t(missing.every((x) => wrong.has(x)) ? 'fields_wrong' : 'fields')}>
      <Rows>
        {[...new Set(missing.map(sectionOf))].map((s) => {
          const here = missing.filter((x) => sectionOf(x) === s);
          return (
            <Row key={s} to={`/profile/${s}`} lead={<Icon name="note-pencil" size={26} />} title={section(s)} sub={here.filter((x) => !wrong.has(x)).map(name).join(', ')}>
              {here.filter((x) => wrong.has(x)).map((x) => <span key={x} className="doc-state bad ap-why"><Icon name="warning-circle/fill" size={18} /><span>{name(x)}. {wrong.get(x)}</span></span>)}
            </Row>
          );
        })}
      </Rows>
    </Section>
  );
}
