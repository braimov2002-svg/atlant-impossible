// Hiding a university, showing it again, taking it out for good.
import { useState } from 'react';
import { api, ApiError } from '../../api';
import { useT } from '../../context';
import { put, useAction } from '../../data';
import { unis } from '../../i18n/universities';
import { confirm, Menu, Sheet, toast } from '../../ui/float';
import { Btn, ErrorLine } from '../../ui/kit';
import { fileOf, refresh, type UniFile } from './check';

/** The menu for the head of the page and what went wrong with it; `onGone` leads away from what was deleted. */
export function useShelf(file: UniFile | null, apps: number, onGone: () => void) {
  const t = useT(unis);
  const act = useAction();
  const [used, setUsed] = useState(false);
  if (!file) return { menu: null, error: null };
  const { id, active, data: { name } } = file;
  const turn = (on: boolean) =>
    act.run(async () => {
      // As it stands on the server: what is being typed here is not saved along with it.
      const now = await api<UniFile>('GET', fileOf(id));
      await api('PUT', fileOf(id), { data: now.data, active: on });
      put<UniFile>(fileOf(id), { ...now, active: on });
      refresh();
      setUsed(false);
      toast(t(on ? 'unhide_done' : 'hide_done'));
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
        throw e;
      }
      refresh();
      toast(t('del_done'));
      onGone();
    });
  };
  return {
    error: used ? null : act.error,
    menu: (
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
            <div className="stack g12"><p>{t('used_text')}</p><ErrorLine error={act.error} /></div>
          </Sheet>
        )}
      </>
    ),
  };
}
