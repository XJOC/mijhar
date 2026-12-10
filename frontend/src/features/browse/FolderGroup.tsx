import { Link } from 'react-router';

import type { WorkspaceFolder } from '../../api/types';
import { Button } from '../../components/Button';
import { Icon } from '../../components/icons';
import { plural, t } from '../../i18n';
import { formatNumber } from '../dashboards/charts/format';
import { useGridShape } from '../workspace/data/grids';
import { dashboardCount, questionCount } from '../workspace/treeModel';
import { dashboardsMatching } from './browseModel';
import { DeleteDashboardStrip, DeleteFolderStrip } from './ConfirmStrips';
import { DashboardTile } from './DashboardTile';
import { useEditing } from './editing';
import { useFolderMenu, type FolderPlace } from './folderMenu';
import { RenameFolder } from './RenameFolder';
import { RowMenu } from './RowMenu';
import { folderColumns, folderSpan, MAP_COLUMNS } from './spans';
import { NewDashboardStrip, NewFolderStrip } from './Strips';

const ONLY: FolderPlace = { first: true, last: true };

/** The folder's name as a link to its page, its count, and for whoever builds in it the "…" menu. */
function Head({ folder, place, managed }: { folder: WorkspaceFolder; place: FolderPlace; managed: boolean }) {
  const { editing } = useEditing();
  const groups = useFolderMenu(folder.id, { adding: true, managed, place });
  if (editing.kind === 'rename-folder' && editing.folderId === folder.id) {
    return <RenameFolder folder={folder} />;
  }
  return (
    <div className="mb-2 flex min-h-control items-center gap-2">
      <Icon name="folder" className="text-muted" />
      <h2 className="min-w-0 truncate text-title font-semibold">
        <Link to={`/folders/${String(folder.id)}`} className="text-ink no-underline hover:text-accent-text">
          {folder.name}
        </Link>
      </h2>
      {/* A folder named only as the way down has no dashboards to count, and a zero beside questions reads as empty. */}
      {!folder.path_only && (folder.dashboards.length > 0 || (folder.question_count ?? 0) === 0) && (
        <span className="font-mono text-mono-small text-muted">{folder.dashboards.length}</span>
      )}
      {(folder.question_count ?? 0) > 0 && (
        <span className="text-label whitespace-nowrap text-muted">{plural('question.count', folder.question_count ?? 0, formatNumber(folder.question_count ?? 0))}</span>
      )}
      {/* The trigger follows the name, so the panel opens towards the page's end. */}
      {folder.can_build === true && <RowMenu label={t('browse.actions_of').replace('{name}', folder.name)} groups={groups} align="start" />}
    </div>
  );
}

/** After an inner folder's dashboard count: its questions, marked, so a folder of questions alone is not read as empty. */
function QuestionTally({ count }: { count: number }) {
  return (
    <span title={plural('question.count', count, formatNumber(count))} className="flex items-center gap-0.5 text-muted">
      <Icon name="bookmark" size={14} />
      <span aria-hidden="true" className="font-mono text-mono-small">
        {count}
      </span>
      <span className="sr-only">{plural('question.count', count, formatNumber(count))}</span>
    </span>
  );
}

/** A section whose folder holds questions and no dashboard: they are listed on its own page. */
function OnlyQuestions({ folder }: { folder: WorkspaceFolder }) {
  const count = folder.question_count ?? 0;
  return (
    <Link
      to={`/folders/${String(folder.id)}`}
      className="flex items-center gap-2.5 rounded-md border border-seam bg-panel px-4 py-3.5 text-control text-ink-2 no-underline transition-colors duration-150 ease-standard hover:bg-cell-hover hover:text-ink"
    >
      <Icon name="bookmark" className="shrink-0 text-muted" />
      <span className="text-pretty">{t('question.open_folder').replace('{count}', plural('question.count', count, formatNumber(count)))}</span>
    </Link>
  );
}

/** The folders inside a section's folder, as the way down to them. */
function Inner({ folders }: { folders: readonly WorkspaceFolder[] }) {
  return (
    <ul aria-label={t('browse.inner_folders')} className="mb-2 flex flex-wrap gap-1.5">
      {folders.map((folder) => (
        <li key={folder.id} className="min-w-0">
          <Link
            to={`/folders/${String(folder.id)}`}
            className="flex min-h-control max-w-full items-center gap-1.5 rounded-sm border border-seam bg-panel px-2.5 text-label text-ink-2 no-underline transition-colors duration-150 ease-standard hover:bg-panel-2 hover:text-ink max-phone:min-h-10"
          >
            <Icon name="folder" size={16} className="shrink-0 text-muted" />
            <span className="truncate">{folder.name}</span>
            {(dashboardCount(folder) > 0 || questionCount(folder) === 0) && <span className="font-mono text-mono-small text-muted">{dashboardCount(folder)}</span>}
            {questionCount(folder) > 0 && <QuestionTally count={questionCount(folder)} />}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function EmptyFolder({ folder }: { folder: WorkspaceFolder }) {
  const { editing, edit, admin } = useEditing();
  const builds = folder.can_build === true;
  const builder = builds ? t('build.empty_folder') : t('browse.folder_empty_viewer');
  return (
    <div className="rounded-md border border-seam bg-panel px-4 py-5 text-control text-ink-2">
      <p>{t('browse.folder_empty')}</p>
      <p className="mt-1 text-label text-muted">{admin ? t('browse.folder_empty_admin') : builder}</p>
      {builds && editing.kind !== 'new-dashboard' && (
        <Button className="mt-3" onClick={() => edit({ kind: 'new-dashboard', folderId: folder.id })}>
          <Icon name="plus" />
          {t('browse.new_dashboard')}
        </Button>
      )}
    </div>
  );
}

interface FolderGroupProps {
  folder: WorkspaceFolder;
  /** A section on the parent's page, with a heading and a share of the page. Without it, the folder's own dashboards on its page. */
  withHead: boolean;
  /** Needed with `withHead`: the folder's menu moves it among its siblings. */
  place?: FolderPlace;
  /** With `withHead`: the folder itself is theirs to rename, move and delete. */
  managed?: boolean;
  /** The page's filter text. */
  filter?: string;
}

/** Whether an inline change is open on this section, which then takes the whole row. */
function useBusy(folderId: number): boolean {
  const { editing } = useEditing();
  if (editing.kind === 'new-folder') {
    return editing.parentId === folderId;
  }
  return (editing.kind === 'rename-folder' || editing.kind === 'confirm-folder' || editing.kind === 'new-dashboard') && editing.folderId === folderId;
}

/**
 * One folder: its heading, the inline rows (new folder, new dashboard, delete),
 * the way to the folders inside it, its tiles in a grid, and the
 * dashboard's delete confirmation under them.
 */
export function FolderGroup({ folder, withHead, place = ONLY, managed = false, filter = '' }: FolderGroupProps) {
  const { editing } = useEditing();
  const { grid } = useGridShape();
  const changing = useBusy(folder.id);
  const shown = dashboardsMatching(folder, filter);
  if (filter.trim() !== '' && shown.length === 0) {
    return null;
  }
  const doomed = editing.kind === 'confirm-dashboard' ? shown.find((dashboard) => dashboard.id === editing.dashboardId) : undefined;
  const busy = changing || doomed !== undefined;
  const hasInner = withHead && folder.folders.length > 0;
  return (
    <section aria-label={folder.name} className={`min-w-0 ${withHead ? folderSpan(shown.length, busy) : ''}`}>
      {withHead && <Head folder={folder} place={place} managed={managed} />}
      {withHead && editing.kind === 'confirm-folder' && editing.folderId === folder.id && (
        <div className="mb-2.5">
          <DeleteFolderStrip folder={folder} />
        </div>
      )}
      {withHead && editing.kind === 'new-folder' && editing.parentId === folder.id && <NewFolderStrip parentId={folder.id} />}
      {editing.kind === 'new-dashboard' && editing.folderId === folder.id && <NewDashboardStrip folderId={folder.id} />}
      {hasInner && <Inner folders={folder.folders} />}
      {/* A folder that holds only questions says so rather than that it is empty; its own page lists them. */}
      {shown.length === 0 && !hasInner && (folder.question_count ?? 0) === 0 && <EmptyFolder folder={folder} />}
      {withHead && folder.dashboards.length === 0 && !hasInner && (folder.question_count ?? 0) > 0 && <OnlyQuestions folder={folder} />}
      {shown.length > 0 && (
        <ul className={`${grid} ${withHead ? folderColumns(shown.length, busy) : MAP_COLUMNS}`}>
          {shown.map((dashboard) => (
            <DashboardTile key={dashboard.id} dashboard={dashboard} builds={folder.can_build === true} />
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
