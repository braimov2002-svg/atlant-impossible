// Notes, for us or for the student, and everything that has happened.
import { useState } from 'react';
import type { AppDetail } from '../../../shared/types';
import { api } from '../../api';
import { useT } from '../../context';
import { invalidate, useAction } from '../../data';
import { desk } from '../../i18n/desk';
import { toast, useUnsaved } from '../../ui/float';
import { Btn, Choice, ErrorLine, Section, TextArea } from '../../ui/kit';
import { History } from '../../ui/history';

export function NotesPart({ a }: { a: AppDetail }) {
  const t = useT(desk);
  const { busy, error, run } = useAction();
  const [note, setNote] = useState('');
  const [to, setTo] = useState<'staff' | 'student'>('staff');
  const words = note.trim();
  useUnsaved(!!words);
  const save = () => words && run(async (tried) => {
    await api('POST', `/applications/${a.id}/notes`, { note: words, public: to === 'student', tried });
    invalidate();
    setNote('');
    setTo('staff');
    toast(t(to === 'student' ? 'note_told' : 'note_kept'));
  });
  return (
    <Section title={t('notes')}>
      <div className="stack g20">
        <form className="stack g12" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <TextArea label={t('note')} value={note} onChange={setNote} rows={2} maxLength={2000} />
          {words && (
            <>
              <Choice label={t('who_sees')} options={[{ value: 'staff', label: t('see_staff') }, { value: 'student', label: t('see_student') }]} value={to} onChange={setTo} />
              <div><Btn type="submit" size="s" busy={busy}>{t(to === 'student' ? 'note_tell' : 'note_keep')}</Btn></div>
            </>
          )}
          <ErrorLine error={error} />
        </form>
        <History events={a.events} student={a.student!.id} />
      </div>
    </Section>
  );
}
