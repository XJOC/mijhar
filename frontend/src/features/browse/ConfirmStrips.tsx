import type { WorkspaceDashboard, WorkspaceFolder } from '../../api/types';
import { showToast } from '../../components/toast';
import { plural, t } from '../../i18n';
import { useEditing } from './editing';
import { ConfirmStrip } from './ConfirmStrip';
import { useDeleteDashboard, useDeleteFolder } from './useBrowseActions';

/** Under the folder's tiles, while its dashboard wears the coral ring. Public links and scheduled reports go with it. */
export function DeleteDashboardStrip({ dashboard }: { dashboard: WorkspaceDashboard }) {
  const { edit } = useEditing();
  const remove = useDeleteDashboard(() => {
    edit({ kind: 'none' });
    showToast({ text: t('browse.deleted').replace('{name}', dashboard.title) });
  });
  const question =
    dashboard.card_count === 0
      ? t('browse.delete_dashboard_bare').replace('{name}', dashboard.title)
      : plural('browse.delete_dashboard_cards', dashboard.card_count, String(dashboard.card_count)).replace('{name}', dashboard.title);
  return (
    <ConfirmStrip
      question={question}
      detail={t('browse.delete_dashboard_detail')}
      confirmLabel={t('browse.delete_dashboard')}
      pending={remove.isPending}
      error={remove.error}
      onConfirm={() => remove.mutate(dashboard.id)}
      onDismiss={() => edit({ kind: 'none' })}
    />
  );
}

/**
 * A folder that still holds dashboards is not deleted: the strip says to move
 * them first, so no dashboard is lost with its folder.
 */
export function DeleteFolderStrip({ folder }: { folder: WorkspaceFolder }) {
  const { edit } = useEditing();
  const remove = useDeleteFolder(() => {
    edit({ kind: 'none' });
    showToast({ text: t('browse.deleted').replace('{name}', folder.name) });
  });
  const count = folder.dashboards.length;
  if (count > 0) {
    return (
      <ConfirmStrip
        question={plural('browse.folder_not_empty', count, String(count)).replace('{name}', folder.name)}
        detail={t('browse.folder_not_empty_detail')}
        dismissLabel={t('browse.ok')}
        onDismiss={() => edit({ kind: 'none' })}
      />
    );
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
