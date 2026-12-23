// Who works here: letting a colleague in, changing what they may do, letting them go.
import { useState } from 'react';
import type { TeamMember } from '../../shared/types';
import { useApp, useFmt, useMe, useT } from '../context';
import { useGet } from '../data';
import { team } from '../i18n/office';
import { Avatar, Banner, Btn, Mark, Page, Row, Rows, Section, Show } from '../ui/kit';
import { useMedia } from '../ui/media';
import { AddSheet } from './office/add';
import { LinkSheet, type Fresh } from './office/link';
import { MemberSheet } from './office/member';
import { OffSheet } from './office/off';
import { WhoCan } from './office/roles';
import '../css/office.css';

type Open = { do: 'add' } | { do: 'see' | 'off'; m: TeamMember } | { do: 'link'; link: Fresh };

export default function Team() {
  const t = useT(team);
  const { features } = useApp();
  const q = useGet<{ team: TeamMember[] }>('/admin/team');
  const wide = useMedia('(min-width: 600px)');
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const see = (m: TeamMember) => setOpen({ do: 'see', m });
  const onLink = (link: Fresh) => setOpen({ do: 'link', link });
  return (
    <Page title={t('team')}>
      <Show q={q} lines={6}>
        {({ team: list }) => {
          const here = list.filter((m) => m.active);
          const away = list.filter((m) => !m.active);
          const alone = here.length === 1;
          return (
            <>
              <div className="stack g24">
                <div className="of-lead">
                  <div>
                    <h2 className="h2">{alone ? t('alone') : t('count', { n: here.length })}</h2>
                    <p className="muted">{t(alone ? 'alone_text' : 'count_text')}</p>
                  </div>
                  <Btn icon="user-plus" onClick={() => setOpen({ do: 'add' })}>{t('add')}</Btn>
                </div>
                {wide ? <Table list={here} see={see} /> : <Rows label={t('team')}>{here.map((m) => <Line key={m.id} m={m} see={see} />)}</Rows>}
                {/* With the mail connected a forgotten password is no trouble. */}
                {!alone && !features.mail && here.filter((m) => m.role === 'admin').length === 1 && <Banner title={t('mine_only')}>{t('mine_only_text')}</Banner>}
              </div>
              {away.length > 0 && (
                <Section title={t('off_list')}>
                  <p className="muted">{t('off_list_text')}</p>
                  <Rows>{away.map((m) => <Row key={m.id} onClick={() => see(m)} title={m.name} sub={m.email} />)}</Rows>
                </Section>
              )}
              <WhoCan />
              {open?.do === 'add' && <AddSheet list={list} onClose={close} onLink={onLink} onSee={see} />}
              {open?.do === 'see' && <MemberSheet m={open.m} onClose={close} onLink={onLink} onOff={() => setOpen({ do: 'off', m: open.m })} />}
              {open?.do === 'off' && <OffSheet m={open.m} list={list} onClose={close} />}
              {open?.do === 'link' && <LinkSheet {...open.link} onClose={close} />}
            </>
          );
        }}
      </Show>
    </Page>
  );
}

interface One { m: TeamMember; see: (m: TeamMember) => void }

/** Never in the app: the link was not used, which is the first thing to look after. */
function Seen({ m }: { m: TeamMember }) {
  const t = useT(team);
  const f = useFmt();
  return m.seen_at ? <>{f.ago(m.seen_at)}</> : <Mark tone="off">{t('seen_never')}</Mark>;
}

function Table({ list, see }: { list: TeamMember[]; see: One['see'] }) {
  const t = useT(team);
  const f = useFmt();
  const me = useMe();
  return (
    <table className="table of-table" aria-label={t('team')}>
      <thead><tr><th>{t('person')}</th><th>{t('role')}</th><th>{t('open_apps')}</th><th>{t('seen')}</th></tr></thead>
      <tbody>
        {list.map((m) => (
          // The name is the button; a press anywhere else in the line does the same, unless words are being selected.
          <tr key={m.id} onClick={(e) => { if (!(e.target as Element).closest('button') && !getSelection()?.toString()) see(m); }}>
            <td><button type="button" className="of-who" onClick={() => see(m)}>{m.name}</button>{m.id === me.id && ` (${t('you')})`}<span className="of-mail">{m.email}</span></td>
            <td>{t(m.role === 'admin' ? 'role_admin' : 'role_staff')}</td>
            <td className="tab-num">{f.num(m.applications)}</td>
            <td><Seen m={m} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Line({ m, see }: One) {
  const t = useT(team);
  const me = useMe();
  return (
    <Row
      onClick={() => see(m)} lead={<Avatar name={m.name} />} title={<>{m.name}{m.id === me.id && <span className="of-me"> ({t('you')})</span>}</>}
      sub={`${t(m.role === 'admin' ? 'role_admin' : 'role_staff')}, ${t(m.applications ? 'open_n' : 'open_0', { n: m.applications })}`}
    >
      <span className="row-sub">{m.seen_at && `${t('seen')}: `}<Seen m={m} /></span>
    </Row>
  );
}
