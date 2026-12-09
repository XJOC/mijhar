import { useNavigate } from 'react-router';

import type { WorkspaceFolder } from '../../api/types';
import { Breadcrumbs, type Crumb } from '../../components/Breadcrumbs';
import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { plural, t } from '../../i18n';
import { Monogram } from '../workspace/Monogram';
import { dashboardCount, folderOf, type FolderPath } from '../workspace/treeModel';
import { FILTER_DASHBOARDS_OVER } from './browseModel';
import { DeleteFolderStrip } from './ConfirmStrips';
import { useEditing } from './editing';
import { placeAmong, useFolderMenu } from './folderMenu';
import { MapHead, PageFilter } from './MapParts';
import { RenameFolder } from './RenameFolder';
import { RowMenu } from './RowMenu';

/** "3 مجلدات · 9 لوحات": the folders in it, and every dashboard under it. */
function countLine(folder: WorkspaceFolder): string {
  const total = dashboardCount(folder);
  const dashboards = plural('browse.dashboards_count', total, String(total));
  const folders = folder.folders.length;
  return folders === 0 ? dashboards : `${plural('browse.folders_count', folders, String(folders))} · ${dashboards}`;
}

function Actions({ folder, siblings }: { folder: WorkspaceFolder; siblings: readonly WorkspaceFolder[] }) {
  const { editing, edit } = useEditing();
  const groups = useFolderMenu(folder.id, placeAmong(siblings, folder.id), false);
  return (
    // One row, on phones too: the two buttons share it and the menu ends it.
    <div className="flex items-center gap-2 max-phone:[&>button]:flex-1">
      {editing.kind !== 'new-folder' && (
        <Button onClick={() => edit({ kind: 'new-folder', parentId: folder.id })}>
          <Icon name="folder" />
          {t('browse.new_folder')}
        </Button>
      )}
      {editing.kind !== 'new-dashboard' && (
        <Button onClick={() => edit({ kind: 'new-dashboard', folderId: folder.id })}>
          <Icon name="plus" />
          {t('browse.new_dashboard')}
        </Button>
      )}
      <RowMenu label={t('browse.actions_of').replace('{name}', folder.name)} groups={groups} className="[&>button]:size-8" />
    </div>
  );
}

interface FolderHeadProps {
  projects: readonly WorkspaceFolder[];
  path: FolderPath;
  filter: string;
  onFilter: (text: string) => void;
}

/** The way down to the folder, its name and counts, and what can be done in it and to it. */
export function FolderHead({ projects, path, filter, onFilter }: FolderHeadProps) {
  const { editing, canEdit } = useEditing();
  const navigate = useNavigate();
  const folder = folderOf(path);
  const parent = path.at(-2);
  const crumbs: Crumb[] = [
    { label: t('nav.home'), to: '/' },
    ...path.slice(0, -1).map((item) => ({ label: item.name, to: `/folders/${String(item.id)}` })),
    { label: folder.name },
  ];
  const filtered = dashboardCount(folder) > FILTER_DASHBOARDS_OVER;
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <div className="mt-2">
        {editing.kind === 'rename-folder' && editing.folderId === folder.id ? (
          <RenameFolder folder={folder} />
        ) : (
          <MapHead lead={parent === undefined ? <Monogram name={folder.name} size="lg" /> : undefined} title={folder.name} line={countLine(folder)}>
            {filtered && <PageFilter label={t('browse.filter_dashboards')} value={filter} onChange={onFilter} />}
            {canEdit && <Actions folder={folder} siblings={parent?.folders ?? projects} />}
          </MapHead>
        )}
      </div>
      {editing.kind === 'confirm-folder' && editing.folderId === folder.id && (
        <div className="mt-3">
          <DeleteFolderStrip folder={folder} onDeleted={() => void navigate(parent === undefined ? '/' : `/folders/${String(parent.id)}`)} />
        </div>
      )}
    </>
  );
}
