import { Link } from 'react-router';

import type { WorkspaceFolder } from '../../api/types';
import { errorMessage } from '../../api/errors';
import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { showToast } from '../../components/toast';
import { t } from '../../i18n';
import type { FolderMove } from '../admin/projects/folderInput';
import { seamedGridClass } from '../workspace/data/grids';
import { dashboardsMatching } from './browseModel';
import { DeleteDashboardStrip, DeleteFolderStrip } from './ConfirmStrips';
import { DashboardTile } from './DashboardTile';
import { useEditing } from './editing';
import { NameForm } from './NameForm';
import { RowMenu } from './RowMenu';
import { folderColumns, folderSpan, MAP_COLUMNS } from './spans';
import { NewDashboardStrip } from './Strips';
import { useMoveFolder, useRenameFolder } from './useBrowseActions';

const ONLY: FolderPlace = { first: true, last: true };

function RenameHead({ folder, projectId }: { folder: WorkspaceFolder; projectId: number }) {
  const { edit } = useEditing();
  const rename = useRenameFolder();
  return (
    <div className="mb-2 min-h-8">
      <NameForm
        initial={folder.name}
        icon="folder"
        label={t('browse.folder_name')}
        submitLabel={t('action.save')}
        hint={t('browse.rename_hint')}
        pending={rename.isPending}
        error={rename.error}
        fill
        onSubmit={(name) => rename.mutate({ projectId, id: folder.id, name }, { onSuccess: () => edit({ kind: 'none' }) })}
        onCancel={() => edit({ kind: 'none' })}
      />
    </div>
  );
}

/** The folder's name as a link to its page, its count, and for an admin the "…" menu. */
function Head({ folder, projectId, place }: { folder: WorkspaceFolder; projectId: number; place: FolderPlace }) {
  const { editing, edit, canEdit } = useEditing();
  const move = useMoveFolder();
  const shift = (direction: FolderMove) =>
    move.mutate({ projectId, id: folder.id, move: direction }, { onError: (error) => showToast({ text: errorMessage(error) }) });
  if (editing.kind === 'rename-folder' && editing.folderId === folder.id) {
    return <RenameHead folder={folder} projectId={projectId} />;
  }
  const groups = [
    [
      { label: t('browse.new_dashboard_here'), icon: 'plus' as const, run: () => edit({ kind: 'new-dashboard', folderId: folder.id }) },
      { label: t('browse.rename'), icon: 'edit' as const, run: () => edit({ kind: 'rename-folder', folderId: folder.id }) },
    ],
    [
      { label: t('browse.move_up'), disabled: place.first, run: () => shift('up') },
      { label: t('browse.move_down'), disabled: place.last, run: () => shift('down') },
    ],
    [{ label: t('browse.delete_folder'), danger: true, run: () => edit({ kind: 'confirm-folder', folderId: folder.id }) }],
  ];
  return (
    <div className="mb-2 flex min-h-8 items-center gap-2">
      <Icon name="folder" className="text-muted" />
      <h2 className="min-w-0 truncate text-title font-semibold">
        <Link to={`/folders/${String(folder.id)}`} className="text-ink no-underline hover:text-accent-text">
          {folder.name}
        </Link>
      </h2>
      <span className="font-mono text-mono-small text-muted">{folder.dashboards.length}</span>
      {canEdit && <RowMenu label={t('browse.actions_of').replace('{name}', folder.name)} groups={groups} />}
    </div>
  );
}

function EmptyFolder({ folderId }: { folderId: number }) {
  const { editing, edit, canEdit } = useEditing();
  return (
    <div className="rounded-md border border-seam bg-panel px-4 py-5 text-control text-ink-2">
      <p>{t('browse.folder_empty')}</p>
      <p className="mt-1 text-label text-muted">{canEdit ? t('browse.folder_empty_admin') : t('browse.folder_empty_viewer')}</p>
      {canEdit && editing.kind !== 'new-dashboard' && (
        <Button className="mt-3" onClick={() => edit({ kind: 'new-dashboard', folderId })}>
          <Icon name="plus" />
          {t('browse.new_dashboard')}
        </Button>
      )}
    </div>
  );
}

/** Whether the folder is the first or the last of its project, which decides what "move" offers. */
export interface FolderPlace {
  first: boolean;
  last: boolean;
}

interface FolderGroupProps {
  folder: WorkspaceFolder;
  projectId: number;
  /** On a project's map the folder has a heading and a share of the page; on its own page, neither. */
  withHead: boolean;
  /** Needed with `withHead`: the folder's menu moves it among its project's folders. */
  place?: FolderPlace;
  /** The project map's filter text. */
  filter?: string;
}

/**
 * One folder: its heading, the inline rows (new dashboard, delete), its tiles in
 * a seamed grid, and the dashboard's delete confirmation under them.
 */
export function FolderGroup({ folder, projectId, withHead, place = ONLY, filter = '' }: FolderGroupProps) {
  const { editing } = useEditing();
  const shown = dashboardsMatching(folder, filter);
  if (filter.trim() !== '' && shown.length === 0) {
    return null;
  }
  const doomed = editing.kind === 'confirm-dashboard' ? shown.find((dashboard) => dashboard.id === editing.dashboardId) : undefined;
  const changing =
    (editing.kind === 'rename-folder' || editing.kind === 'confirm-folder' || editing.kind === 'new-dashboard') && editing.folderId === folder.id;
  const busy = changing || doomed !== undefined;
  return (
    <section aria-label={folder.name} className={`min-w-0 ${withHead ? folderSpan(shown.length, busy) : ''}`}>
      {withHead && <Head folder={folder} projectId={projectId} place={place} />}
      {withHead && editing.kind === 'confirm-folder' && editing.folderId === folder.id && (
        <div className="mb-2.5">
          <DeleteFolderStrip folder={folder} />
        </div>
      )}
      {editing.kind === 'new-dashboard' && editing.folderId === folder.id && <NewDashboardStrip folderId={folder.id} />}
      {shown.length === 0 ? (
        <EmptyFolder folderId={folder.id} />
      ) : (
        <ul className={`${seamedGridClass} ${withHead ? folderColumns(shown.length, busy) : MAP_COLUMNS}`}>
          {shown.map((dashboard) => (
            <DashboardTile key={dashboard.id} dashboard={dashboard} />
          ))}
        </ul>
      )}
      {doomed !== undefined && (
        <div className="mt-2.5">
          <DeleteDashboardStrip dashboard={doomed} />
        </div>
      )}
    </section>
  );
}
