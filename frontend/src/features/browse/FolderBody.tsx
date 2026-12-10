import { t } from '../../i18n';
import { folderOf, managesFolder, type FolderPath } from '../workspace/treeModel';
import { dashboardsMatching } from './browseModel';
import { useEditing } from './editing';
import { FolderGroup } from './FolderGroup';
import { placeAmong } from './folderMenu';
import { NoMatch } from './MapParts';
import { MAP_COLUMNS } from './spans';
import { NewFolderStrip } from './Strips';

/** The folders inside the page's folder as sections packed on the page, then its own dashboards. */
export function FolderBody({ path, filter, onClearFilter }: { path: FolderPath; filter: string; onClearFilter: () => void }) {
  const { editing, admin } = useEditing();
  const folder = folderOf(path);
  const inner = folder.folders;
  const filtering = filter.trim() !== '';
  const matches = [folder, ...inner].some((item) => dashboardsMatching(item, filter).length > 0);
  const adding = editing.kind === 'new-dashboard' && editing.folderId === folder.id;
  const own = folder.dashboards.length > 0 || inner.length === 0 || adding;
  return (
    <>
      {editing.kind === 'new-folder' && editing.parentId === folder.id && (
        <div className="mt-4.5">
          <NewFolderStrip parentId={folder.id} />
        </div>
      )}
      {filtering && !matches && <NoMatch message={t('browse.no_dashboard_match').replace('{text}', filter.trim())} onClear={onClearFilter} />}
      {inner.length > 0 && (
        <div className={`mt-4.5 grid gap-x-4 gap-y-6.5 ${MAP_COLUMNS}`}>
          {inner.map((item) => (
            <FolderGroup key={item.id} folder={item} withHead place={placeAmong(inner, item.id)} managed={managesFolder([...path, item], admin)} filter={filter} />
          ))}
        </div>
      )}
      {own && (
        <div className="mt-6.5">
          {inner.length > 0 && folder.dashboards.length > 0 && <h2 className="mb-2.5 text-title font-semibold">{t('browse.own_dashboards')}</h2>}
          <FolderGroup folder={folder} withHead={false} filter={filter} />
        </div>
      )}
    </>
  );
}
