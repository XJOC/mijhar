import { useNavigate } from 'react-router';

import type { WorkspaceFolder } from '../../api/types';
import { Breadcrumbs, type Crumb } from '../../components/Breadcrumbs';
import { Icon } from '../../components/icons';
import { plural, t } from '../../i18n';
import { NAMED_ACTION } from '../dashboards/cardTools';
import { Monogram } from '../workspace/Monogram';
import { buildsSomewhere, dashboardCount, folderOf, managesFolder, questionCount, type FolderPath } from '../workspace/treeModel';
import { FILTER_DASHBOARDS_OVER } from './browseModel';
import { DeleteFolderStrip } from './ConfirmStrips';
import { useEditing } from './editing';
import { placeAmong, useFolderMenu } from './folderMenu';
import { MapHead, PageFilter } from './MapParts';
import { RenameFolder } from './RenameFolder';
import { RowMenu } from './RowMenu';

/** "3 مجلدات · 9 لوحات · 4 أسئلة": the folders in it, and every dashboard and question under it. */
function countLine(folder: WorkspaceFolder): string {
  const total = dashboardCount(folder);
  const asked = questionCount(folder);
  const folders = folder.folders.length;
  return [
    ...(folders === 0 ? [] : [plural('browse.folders_count', folders, String(folders))]),
    plural('browse.dashboards_count', total, String(total)),
    ...(asked === 0 ? [] : [plural('question.count', asked, String(asked))]),
  ].join(' · ');
}

interface ActionsProps {
  folder: WorkspaceFolder;
  siblings: readonly WorkspaceFolder[];
  /** The folder itself is theirs to rename, move and delete. */
  managed: boolean;
}

function Actions({ folder, siblings, managed }: ActionsProps) {
  const { editing, edit } = useEditing();
  const groups = useFolderMenu(folder.id, { adding: false, managed, place: placeAmong(siblings, folder.id) });
  return (
    // One row, on phones too: the two actions share it and the menu ends it.
    <div className="flex items-center gap-2 max-phone:[&>button]:flex-1">
      {folder.can_build === true && editing.kind !== 'new-folder' && (
        <button type="button" className={NAMED_ACTION} onClick={() => edit({ kind: 'new-folder', parentId: folder.id })}>
          <Icon name="folder" />
          {t('browse.new_folder')}
        </button>
      )}
      {folder.can_build === true && editing.kind !== 'new-dashboard' && (
        <button type="button" className={NAMED_ACTION} onClick={() => edit({ kind: 'new-dashboard', folderId: folder.id })}>
          <Icon name="plus" />
          {t('browse.new_dashboard')}
        </button>
      )}
      {managed && <RowMenu label={t('browse.actions_of').replace('{name}', folder.name)} groups={groups} className="[&>button]:size-control max-phone:[&>button]:size-11" />}
    </div>
  );
}

/** The counts, and for someone who builds somewhere, why this folder offers them nothing to change. */
function headLine(folder: WorkspaceFolder, builder: boolean): string {
  if (!builder || folder.can_build === true) {
    return countLine(folder);
  }
  return folder.path_only ? t('build.path_only') : `${countLine(folder)}. ${t('build.view_only')}`;
}

/** "تبني هنا", beside the folder's name, for someone who builds in it by their role. */
function BuildTag() {
  return (
    <span className="inline-flex h-5.5 items-center gap-1.5 rounded-xs border border-accent/45 bg-accent-wash px-2 text-label-small text-accent-text">
      <Icon name="build" size={14} />
      {t('build.here')}
    </span>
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
  const { editing, admin } = useEditing();
  const navigate = useNavigate();
  const folder = folderOf(path);
  const parent = path.at(-2);
  const crumbs: Crumb[] = [
    { label: t('nav.home'), to: '/' },
    ...path.slice(0, -1).map((item) => ({ label: item.name, to: `/folders/${String(item.id)}` })),
    { label: folder.name },
  ];
  const asked = folder.question_count ?? 0;
  const filtered = dashboardCount(folder) + asked > FILTER_DASHBOARDS_OVER;
  const builds = folder.can_build === true;
  const builder = !admin && buildsSomewhere(projects);
  return (
    <>
      <Breadcrumbs items={crumbs} />
      <div className="mt-2">
        {editing.kind === 'rename-folder' && editing.folderId === folder.id ? (
          <RenameFolder folder={folder} />
        ) : (
          <MapHead
            lead={parent === undefined ? <Monogram name={folder.name} size="lg" /> : undefined}
            title={folder.name}
            tag={!admin && builds ? <BuildTag /> : undefined}
            line={headLine(folder, builder)}
          >
            {filtered && <PageFilter label={t(asked > 0 ? 'browse.filter_named' : 'browse.filter_dashboards')} value={filter} onChange={onFilter} />}
            {builds && <Actions folder={folder} siblings={parent?.folders ?? projects} managed={managesFolder(path, admin)} />}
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
