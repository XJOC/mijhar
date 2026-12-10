import type { WorkspaceDashboard, WorkspaceFolder } from '../../api/types';
import { showToast } from '../../components/toast';
import { plural, t } from '../../i18n';
import { useEditing } from './editing';
import { ConfirmStrip } from './ConfirmStrip';
import { useDeleteFolder, useTrashDashboard } from './useBrowseActions';

/** Under the folder's tiles, while its dashboard wears the coral ring. Public links, alerts and reports stop while it is in the trash. */
export function TrashDashboardStrip({ dashboard }: { dashboard: WorkspaceDashboard }) {
  const { edit, admin } = useEditing();
  const remove = useTrashDashboard(() => {
    edit({ kind: 'none' });
    showToast({ text: t('browse.trashed_dashboard').replace('{name}', dashboard.title) });
  });
  const question =
    dashboard.card_count === 0
      ? t('browse.delete_dashboard_bare').replace('{name}', dashboard.title)
      : plural('browse.delete_dashboard_cards', dashboard.card_count, String(dashboard.card_count)).replace('{name}', dashboard.title);
  return (
    <ConfirmStrip
      question={question}
      // Only an admin moves a dashboard that has links or reports to stop.
      detail={admin ? t('browse.trash_dashboard_detail') : t('browse.trash_detail')}
      confirmLabel={t('action.move_to_trash')}
      pending={remove.isPending}
      error={remove.error}
      onConfirm={() => remove.mutate(dashboard.id)}
      onDismiss={() => edit({ kind: 'none' })}
    />
  );
}

/** Why a folder that still holds something stays, or null when it is empty. */
function whyKept(folder: WorkspaceFolder): { question: string; detail: string } | null {
  const dashboards = folder.dashboards.length;
  if (dashboards > 0) {
    const question = plural('browse.folder_not_empty', dashboards, String(dashboards));
    return { question: question.replace('{name}', folder.name), detail: t('browse.folder_not_empty_detail') };
  }
  const folders = folder.folders.length;
  if (folders > 0) {
    const question = plural('browse.folder_has_folders', folders, String(folders));
    return { question: question.replace('{name}', folder.name), detail: t('browse.folder_has_folders_detail') };
  }
  const asked = folder.question_count ?? 0;
  if (asked === 0) {
    return null;
  }
  const question = plural('browse.folder_has_questions', asked, String(asked));
  return { question: question.replace('{name}', folder.name), detail: t('browse.folder_has_questions_detail') };
}

/**
 * A folder that still holds folders, dashboards or questions is not deleted: the strip
 * says to move them first, so nothing is lost with it.
 */
export function DeleteFolderStrip({ folder, onDeleted }: { folder: WorkspaceFolder; onDeleted?: () => void }) {
  const { edit } = useEditing();
  const remove = useDeleteFolder(() => {
    edit({ kind: 'none' });
    showToast({ text: t('browse.deleted').replace('{name}', folder.name) });
    onDeleted?.();
  });
  const kept = whyKept(folder);
  if (kept !== null) {
    return <ConfirmStrip question={kept.question} detail={kept.detail} dismissLabel={t('browse.ok')} onDismiss={() => edit({ kind: 'none' })} />;
  }
  return (
    <ConfirmStrip
      question={t('browse.delete_folder_question').replace('{name}', folder.name)}
      detail={t('browse.delete_folder_detail')}
      confirmLabel={t('browse.delete_folder')}
      pending={remove.isPending}
      error={remove.error}
      onConfirm={() => remove.mutate(folder.id)}
      onDismiss={() => edit({ kind: 'none' })}
    />
  );
}
