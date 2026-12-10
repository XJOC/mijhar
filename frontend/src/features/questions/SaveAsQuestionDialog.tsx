// "احفظ كسؤال" on a card: only the folder is asked, since the card gives the question its name and query.

import { useId, useState } from 'react';
import { useNavigate } from 'react-router';

import { questionKeys, saveCardAsQuestion } from '../../api/questions';
import type { Widget } from '../../api/types';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { inputClass } from '../../components/form';
import { showToast } from '../../components/toast';
import { t } from '../../i18n';
import { useAdminMutation } from '../admin/adminQueries';
import { useMe } from '../auth/useMe';
import { dashboardQueryKey } from '../dashboards/useDashboard';
import { useWorkspaceTree, WORKSPACE_TREE_KEY } from '../workspace/useWorkspaceTree';
import { findDashboard, folderOf, pathName } from '../workspace/treeModel';
import { questionFolders } from './access';
import { questionPath } from './placing';
import { SaveError } from './SaveError';

export interface SaveAsQuestionProps {
  widget: Pick<Widget, 'id' | 'title' | 'dashboard_id'>;
  onClose: () => void;
}

/** The folders to choose from and the save itself; `done` runs once the card shows the question. */
function useSaving(widget: SaveAsQuestionProps['widget'], done: () => void) {
  const admin = useMe().data?.role === 'admin';
  const projects = useWorkspaceTree().data?.projects ?? [];
  const navigate = useNavigate();
  const folders = questionFolders(projects, admin);
  // Beside its board unless another folder is picked.
  const home = findDashboard(projects, widget.dashboard_id)?.path;
  const preset = folders.find((path) => home !== undefined && folderOf(path).id === folderOf(home).id) ?? folders[0];
  const [picked, setPicked] = useState<number | null>(null);
  const folderId = picked ?? (preset === undefined ? null : folderOf(preset).id);
  const save = useAdminMutation(
    (folder: number) => saveCardAsQuestion(widget.id, folder),
    [dashboardQueryKey(widget.dashboard_id), questionKeys.all, WORKSPACE_TREE_KEY],
  );

  function submit() {
    if (folderId === null || save.isPending) {
      return;
    }
    const folder = folders.find((path) => folderOf(path).id === folderId);
    save.mutate(folderId, {
      onSuccess: (card) => {
        const asked = card?.question;
        const text = t('question.saved_in').replace('{folder}', folder === undefined ? '' : folderOf(folder).name);
        const open = asked?.open === true ? { action: { label: t('question.open'), run: () => void navigate(questionPath(asked.id)) } } : {};
        showToast({ text, ...open }, 8);
        done();
      },
    });
  }

  return { folders, folderId, pick: setPicked, submit, pending: save.isPending, error: save.error };
}

export function SaveAsQuestionDialog({ widget, onClose }: SaveAsQuestionProps) {
  const fieldId = useId();
  const saving = useSaving(widget, onClose);
  return (
    <Dialog
      title={t('question.save_title').replace('{name}', widget.title)}
      busy={saving.pending}
      onClose={onClose}
      onSubmit={saving.submit}
      actions={
        <>
          <Button disabled={saving.pending} onClick={onClose}>
            {t('action.cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={saving.folderId === null || saving.pending}>
            {saving.pending ? t('form.saving') : t('question.save_submit')}
          </Button>
        </>
      }
    >
      <label htmlFor={fieldId} className="text-label text-muted">
        {t('question.folder')}
      </label>
      <select
        id={fieldId}
        value={saving.folderId ?? ''}
        onChange={(event) => saving.pick(Number(event.target.value))}
        disabled={saving.pending}
        className={`${inputClass} bg-bg`}
      >
        {saving.folders.map((path) => (
          <option key={folderOf(path).id} value={folderOf(path).id}>
            {pathName(path)}
          </option>
        ))}
      </select>
      <p className="text-label text-muted text-pretty">{t('question.save_note')}</p>
      <SaveError error={saving.error} conflict="question.save_conflict" />
    </Dialog>
  );
}
