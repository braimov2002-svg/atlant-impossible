// What a colleague may do, in words: under the choice of a role, and for the whole team.
import { useT } from '../../context';
import { team } from '../../i18n/office';
import { Choice, Section } from '../../ui/kit';

export type TeamRole = 'staff' | 'admin';

export function RoleChoice({ value, onChange }: { value: TeamRole; onChange: (v: TeamRole) => void }) {
  const t = useT(team);
  return <Choice label={t('role')} hint={t(`role_${value}_is`)} value={value} onChange={onChange} options={[{ value: 'staff', label: t('role_staff') }, { value: 'admin', label: t('role_admin') }]} />;
}

export function WhoCan() {
  const t = useT(team);
  return (
    <Section title={t('can')}>
      <div className="cols of-can">
        {(['staff', 'admin'] as const).map((role) => (
          <div key={role} className="stack g8">
            <h3 className="h3">{t(`can_${role}`)}</h3>
            <ul>{([1, 2, 3, 4, 5] as const).map((n) => <li key={n}>{t(`can_${role}_${n}`)}</li>)}</ul>
          </div>
        ))}
      </div>
    </Section>
  );
}
