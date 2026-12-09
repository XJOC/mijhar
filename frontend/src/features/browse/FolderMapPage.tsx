import { useLocation, useParams } from 'react-router';

import { Breadcrumbs, type Crumb } from '../../components/Breadcrumbs';
import { Button } from '../../components/Button';
import { ErrorState, NotFound } from '../../components/ErrorState';
import { Icon } from '../../components/icons';
import { plural, t } from '../../i18n';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { findFolder } from './browseModel';
import { EditingScope } from './EditingScope';
import { isFolderPageState, NOT_EDITING, useEditing } from './editing';
import { FolderGroup } from './FolderGroup';
import { MapHead, TileSkeletons } from './MapParts';

function Loaded({ folderId }: { folderId: number }) {
  const tree = useWorkspaceTree();
  const { editing, edit, canEdit } = useEditing();
  const projects = tree.data?.projects ?? [];
  const found = findFolder(projects, folderId);
  if (found === null) {
    return <NotFound message={t('state.not_found')} />;
  }
  const { project, folder } = found;
  const crumbs: Crumb[] = [{ label: t('nav.dashboards'), to: '/dashboards' }];
  if (projects.length > 1) {
    crumbs.push({ label: project.name, to: `/projects/${String(project.id)}` });
  }
  crumbs.push({ label: folder.name });
  const count = folder.dashboards.length;
  const line =
    count === 0
      ? t('browse.folder_empty_line').replace('{project}', project.name)
      : `${plural('browse.dashboards_count', count, String(count))} ${t('browse.in_project').replace('{project}', project.name)}.`;
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <div className="mt-2">
        <MapHead title={folder.name} line={line}>
          {canEdit && editing.kind !== 'new-dashboard' && (
            <Button onClick={() => edit({ kind: 'new-dashboard', folderId: folder.id })}>
              <Icon name="plus" />
              {t('browse.new_dashboard')}
            </Button>
          )}
        </MapHead>
      </div>
      <div className="mt-4.5">
        <FolderGroup folder={folder} projectId={project.id} withHead={false} />
      </div>
    </>
  );
}

/** `/folders/:id`: the folder's dashboards across the full width. A dashboard's "حذف اللوحة" lands here with its confirmation open. */
export function FolderMapPage() {
  const id = Number(useParams().id);
  const tree = useWorkspaceTree();
  const state: unknown = useLocation().state;
  const initial = isFolderPageState(state) ? { kind: 'confirm-dashboard' as const, dashboardId: state.confirmDashboard } : NOT_EDITING;
  return (
    <EditingScope initial={initial}>
      {tree.isPending && (
        <>
          <MapHead title={t('nav.dashboards')} />
          <div className="mt-4.5">
            <TileSkeletons count={4} />
          </div>
        </>
      )}
      {tree.isError && (
        <>
          <MapHead title={t('nav.dashboards')} />
          <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />
        </>
      )}
      {tree.isSuccess && <Loaded folderId={id} />}
    </EditingScope>
  );
}
