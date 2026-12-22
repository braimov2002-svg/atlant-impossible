// Hiding a university, showing it again, taking it out for good.
import { useState } from 'react';
import { api, ApiError } from '../../api';
import { useErrorText, useT } from '../../context';
import { put, useAction } from '../../data';
import { unis } from '../../i18n/universities';
import { confirm, Menu, Sheet, toast } from '../../ui/float';
import { Btn } from '../../ui/kit';
import { fileOf, refresh, type UniFile } from './check';

/** The menu for the head of the page; `onGone` leads away from what was deleted, `onWrong` shows what the server does not take. */
export function useShelf(file: UniFile | null, apps: number, onGone: () => void, onWrong: (problems: string[]) => void) {
  const t = useT(unis);
  const say = useErrorText();
  const act = useAction();
  const [used, setUsed] = useState(false);
  if (!file) return null;
  const { id, active, data: { name } } = file;
  const turn = (on: boolean) =>
    act.run(async () => {
      try {
        // As it stands on the server: what is being typed here is not saved along with it.
        const now = await api<UniFile>('GET', fileOf(id));
        await api('PUT', fileOf(id), { data: now.data, active: on, was: now.updated_at });
        put<UniFile>(fileOf(id), { ...now, active: on });
        setUsed(false);
        toast(t(on ? 'unhide_done' : 'hide_done'));
      } catch (e) {
        if (e instanceof ApiError && e.code === 'invalid_university') onWrong(e.data.problems);
        toast(say(e), { tone: 'bad' });
      }
      // Also when it failed: perhaps only the answer did not arrive.
      refresh();
    });
  const ask = async (on: boolean) => {
    if (await confirm(on ? { title: t('unhide_ask', { name }), text: t('unhide_text'), yes: t('unhide') } : { title: t('hide_ask', { name }), text: t('hide_text'), yes: t('hide') })) void turn(on);
  };
  const remove = async () => {
    if (apps > 0) return setUsed(true);
    if (!(await confirm({ title: t('del_ask', { name }), text: t('del_text'), yes: t('remove'), danger: true }))) return;
    void act.run(async () => {
      try {
        await api('DELETE', fileOf(id));
      } catch (e) {
        // Somebody has just begun an application.
        if (e instanceof ApiError && e.code === 'in_use') return setUsed(true);
        // Gone already: a moment ago, only the answer did not arrive, or by a colleague.
        if (!(e instanceof ApiError && e.code === 'not_found')) return toast(say(e), { tone: 'bad' });
      }
      refresh();
      toast(t('del_done'));
      onGone();
    });
  };
  return (
    <>
      <Menu
        label={t('actions')}
        items={[
          active ? { label: t('hide'), icon: 'eye-slash', run: () => void ask(false) } : { label: t('unhide'), icon: 'eye', run: () => void ask(true) },
          { label: t('remove'), icon: 'trash', bad: true, run: () => void remove() },
        ]}
      />
      {used && (
        <Sheet
          title={t('used')} onClose={() => setUsed(false)}
          foot={<><Btn kind="line" onClick={() => setUsed(false)}>{t('close')}</Btn>{active && <Btn icon="eye-slash" busy={act.busy} onClick={() => void turn(false)}>{t('hide')}</Btn>}</>}
        >
          <p>{t('used_text')}</p>
        </Sheet>
      )}
    </>
  );
}
