import { useState } from 'react';
import { useLocation, useParams } from 'react-router';

import { ErrorState, NotFound } from '../../components/ErrorState';
import { SkeletonBar } from '../../components/Skeleton';
import { t } from '../../i18n';
import { findFolder } from '../workspace/treeModel';
import { useWorkspaceTree } from '../workspace/useWorkspaceTree';
import { EditingScope } from './EditingScope';
import { isFolderPageState, NOT_EDITING } from './editing';
import { FolderBody } from './FolderBody';
import { FolderHead } from './FolderHead';
import { TileSkeletons } from './MapParts';

function Loaded({ folderId }: { folderId: number }) {
  const tree = useWorkspaceTree();
  const [filter, setFilter] = useState('');
  const projects = tree.data?.projects ?? [];
  const path = findFolder(projects, folderId);
  if (path === null) {
    return <NotFound message={t('state.not_found')} />;
  }
  return (
    <>
      <FolderHead projects={projects} path={path} filter={filter} onFilter={setFilter} />
      <FolderBody path={path} filter={filter} onClearFilter={() => setFilter('')} />
    </>
  );
}

/**
 * `/folders/:id`: the folders inside it as sections, then its own dashboards.
 * A dashboard's "حذف اللوحة" lands here with its confirmation open.
 */
export function FolderMapPage() {
  const id = Number(useParams().id);
  const tree = useWorkspaceTree();
  const state: unknown = useLocation().state;
  const initial = isFolderPageState(state) ? { kind: 'confirm-dashboard' as const, dashboardId: state.confirmDashboard } : NOT_EDITING;
  return (
    // Keyed by the folder, so a change left open on one page is not open on the next.
    <EditingScope key={id} initial={initial}>
      {tree.isPending && (
        <>
          <SkeletonBar className="h-7 w-48" />
          <div className="mt-4.5">
            <TileSkeletons count={4} />
          </div>
        </>
      )}
      {tree.isError && <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />}
      {tree.isSuccess && <Loaded folderId={id} />}
    </EditingScope>
  );
}
