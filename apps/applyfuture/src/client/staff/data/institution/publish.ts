// Publishing, hiding and deleting an institution: what only an administrator does.
import { tashkentToday } from '../../../../shared/dates';
import { api, ApiError } from '../../../api';
import { useErrorText, useMe } from '../../../context';
import { invalidate, useAction } from '../../../data';
import { go } from '../../../router';
import { confirm, toast } from '../../../ui/float';
import { isOpen, useDesk } from '../facts';
import { gapsOf } from './way';

/** The desk, its numbers and what students read are not what they were. */
export const settle = () => invalidate('/data', '/staff/dashboard', '/catalog');

export function usePublishing() {
  const { institution, facts, words: { t, f } } = useDesk();
  const { place, blocks, shown, applications } = institution!;
  const { name } = place;
  const me = useMe();
  const errorText = useErrorText();
  const { busy, run } = useAction();
  const country = f.country(place.country);

  const turn = (state: 'published' | 'hidden') =>
    run(async () => {
      try {
        await api('POST', `/data/institutions/${place.id}/state`, { state });
        toast(t(state === 'published' ? 'i_publish_done' : place.active ? 'i_hide_done' : 'i_unpublish_done'), { tone: 'ok' });
      } catch (e) {
        toast(errorText(e), { tone: 'bad' });
      }
      // Also when it failed: perhaps only the answer did not arrive.
      await settle();
    });
  const publish = async () => {
    const today = tashkentToday();
    const open = shown.programs.filter((p) => gapsOf(p, today).length).length;
    const left = facts.filter(isOpen).length;
    const text = [
      blocks.includes('country') ? t('i_publish_later', { country }) : t('i_publish_now'),
      open ? t('i_publish_gaps', { n: open }) : '',
      left ? t('i_publish_left', { n: left }) : '',
    ].filter(Boolean).join(' ');
    if (await confirm({ title: t(place.state === 'hidden' ? 'i_again_ask' : 'i_publish_ask', { name }), text, yes: t(place.state === 'hidden' ? 'i_again' : 'i_publish') })) await turn('published');
  };
  /** One that is published and not seen would come back by itself: what is taken back then is the publishing. */
  const hide = async () => {
    const yes = await confirm(
      place.active
        ? { title: t('i_hide_ask', { name }), text: t(applications ? 'i_hide_used' : 'i_hide_text'), yes: t('i_hide') }
        : { title: t('i_unpublish_ask', { name }), text: t('i_unpublish_text'), yes: t('i_unpublish') },
    );
    if (yes) await turn('hidden');
  };
  const remove = async () => {
    if (!(await confirm({ title: t('i_delete_ask', { name }), text: t('i_delete_text'), yes: t('i_delete'), danger: true }))) return;
    await run(async () => {
      try {
        await api('DELETE', `/data/institutions/${place.id}`);
      } catch (e) {
        // Gone already: a moment ago, only the answer did not arrive, or by a colleague.
        if (!(e instanceof ApiError && e.status === 404)) {
          toast(errorText(e), { tone: 'bad' });
          return settle();
        }
      }
      // First away from the page, then everything is read anew: it would only find that this one is missing.
      await go(`/staff/data/${place.country}`, { replace: true, force: true });
      settle();
      toast(t('i_delete_done', { name }), { tone: 'ok' });
    });
  };
  return {
    admin: me?.role === 'admin',
    /** Nothing more has to be confirmed before it can be published. */
    ready: !blocks.some((b) => b !== 'country'),
    busy, publish, hide, remove,
  };
}
