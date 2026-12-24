import { useState } from 'react';

import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Field, inputClass } from '../../components/form';
import { t } from '../../i18n';
import { SaveError } from '../questions/SaveError';
import type { FolderPath } from '../workspace/treeModel';
import { FolderPick } from './FolderPick';
import type { CardDraft } from './useCardDraft';

interface SaveQuestionDialogProps {
  draft: CardDraft;
  folders: readonly FolderPath[];
  folderId: number;
  onFolder: (folderId: number) => void;
  onSave: (title: string) => void;
  onClose: () => void;
}

/** A new question's save: its name, offered from its own words, and the folder it shows in. */
export function SaveQuestionDialog({ draft, folders, folderId, onFolder, onSave, onClose }: SaveQuestionDialogProps) {
  const { save, form, setForm } = draft;
  const [title, setTitle] = useState(draft.name);
  const blank = title.trim() === '';
  function back() {
    // A name written here is the question's from now on, saved or not.
    if (!blank && title !== draft.name) setForm({ ...form, title });
    onClose();
  }
  return (
    <Dialog
      title={t('question.save')}
      busy={save.pending}
      onClose={back}
      onSubmit={() => !blank && !save.pending && onSave(title)}
      actions={
        <>
          <Button disabled={save.pending} onClick={back}>{t('question.back')}</Button>
          <Button type="submit" variant="primary" disabled={blank || save.pending}>
            {save.pending ? t('form.saving') : t('action.save')}
          </Button>
        </>
      }
    >
      <Field label={t('question.name')}>
        {(field) => (
          <input {...field} autoFocus value={title} disabled={save.pending} onFocus={(event) => event.target.select()} onChange={(event) => setTitle(event.target.value)} className={inputClass} />
        )}
      </Field>
      <FolderPick stacked folders={folders} value={folderId} onChange={onFolder} disabled={save.pending} />
      <SaveError error={save.error} conflict="question.limit" />
    </Dialog>
  );
}
